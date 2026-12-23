"""Media library — per-user workspaces on top of S3.

Staff (admin | manager | field_staff):
  POST   /api/media-library                upload into own workspace
  GET    /api/media-library                list / search / sort / paginate
  GET    /api/media-library/{id}           detail + site-usage cross-reference
  PATCH  /api/media-library/{id}           edit title / description / tags
  GET    /api/media-library/projects       project folders with counts
  POST   /api/media-library/{id}/project   file under a project, or unfile

A folder is named by a folder id: a proposal's id ("7", or 7), or "f" and a
fundraising project's id ("f3"). Every `project_id` this module accepts takes
either; "unassigned" (where accepted) is media filed under neither.
  POST   /api/media-library/{id}/submit    owner: private -> submitted
  POST   /api/media-library/{id}/withdraw  owner: submitted -> private
  DELETE /api/media-library/{id}           owner (private only) or admin/manager

Admin or manager only:
  GET    /api/media-library/workspaces     workspaces with counts and total size
  POST   /api/media-library/{id}/review    approve -> public, reject/unpublish -> private
  POST   /api/media-library/bulk/review    the same decision on many ids at once
  POST   /api/media-library/{id}/reassign  move an asset into another workspace

Upload, listing, detail, metadata editing, reassignment, the workspaces
summary, submit/review and delete shipped in Tasks 5-9. Byte serving lives
in media_library_files.py. The upload endpoint's
byte-sniffing/compression/EXIF-stripping/thumbnailing/checksum/S3 pipeline
lives in media_library_upload.py; this module keeps the routing, the
permission predicates and the status transitions.
"""
from __future__ import annotations

import os
from datetime import datetime
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, model_validator
from sqlalchemy import case, func
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from auth_utils import MANAGER_ROLES, STAFF_ROLES, role_of, get_current_manager_or_admin, get_current_staff
from database import get_db
import drive_mirror
from logging_config import get_logger
from media_library_service import (
    asset_file_url,
    build_object_key,
    build_search_text,
    detect_media_type,
    normalize_tags,
    parse_tag_input,
    search_pattern,
    serialize_asset,
    tag_filter_pattern,
    unsupported_hint,
    validate_tags,
)
from media_library_upload import (
    ContentTypeMismatch,
    cleanup_upload_artifacts,
    process_upload_bytes,
    store_original,
    store_processed_upload,
)
from models import FundraisingProject, MediaAsset, ProjectProposal, ProposalVersion, User
from project_codes import code_for
from proposal_service import COMPLETED, FUNDED, REPORT_CHANGES_REQUESTED, REPORT_SUBMITTED
from routers.s3_media import get_media_usage
from s3_service import get_file_url

logger = get_logger(__name__)
router = APIRouter()

MAX_MEDIA_UPLOAD_MB = int(os.getenv("MAX_MEDIA_UPLOAD_MB", "100"))
MAX_UPLOAD_BYTES = MAX_MEDIA_UPLOAD_MB * 1024 * 1024


# ── Helpers ──────────────────────────────────────────────────────────

def usage_for_asset(asset: MediaAsset, db: Session) -> dict:
    """Where an asset is used across the public site.

    Thin wrapper over routers.s3_media.get_media_usage so every caller goes
    through asset_file_url() for the string it matches on, rather than each
    retyping it — see that function's docstring for why a second spelling
    would be a silent failure, not a loud one.

    A backfilled (Task 18) legacy asset is referenced in content tables by
    the proxy URL get_file_url() produces, not by the id-addressed one this
    module writes for everything uploaded through it — get_media_usage
    matches by exact string equality, so a legacy asset needs both
    spellings asked for or this reports zero usage for exactly the
    population most likely to already be live on the public site. Object
    keys built by build_object_key() always start with "workspaces/"; a key
    that doesn't is from before this module existed.
    """
    usage = get_media_usage(asset_file_url(asset.id), db)
    if not asset.object_key.startswith("workspaces/"):
        legacy = get_media_usage(get_file_url(asset.object_key), db)
        for key, rows in legacy.items():
            usage[key] = usage[key] + rows
    return usage


def _load_asset(db: Session, asset_id: int) -> MediaAsset:
    asset = db.query(MediaAsset).filter(MediaAsset.id == asset_id).first()
    if asset is None:
        raise HTTPException(status_code=404, detail="Media not found")
    return asset


def _is_reviewer(user: User) -> bool:
    """Admin or manager: the two roles that see and moderate every workspace."""
    return role_of(user) in MANAGER_ROLES


def _require_can_view(asset: MediaAsset, user: User) -> None:
    """Owner, admin or manager. 404 rather than 403: a 403 confirms it exists."""
    if _is_reviewer(user):
        return
    if asset.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Media not found")


def _require_can_edit(asset: MediaAsset, user: User) -> None:
    """Owner, admin or manager — except a non-admin owner may not edit a
    public asset.

    Reassignment can hand a field-staff member ownership of an asset that is
    already live on the public site; once it is public, changing its title,
    description or tags is a reviewer action, not an owner action. This is a
    real 403, not the existence-hiding 404 above: the owner already knows
    the asset exists (it's in their own workspace) and is being told about a
    genuine permission, not probing for one.
    """
    _require_can_view(asset, user)
    if _is_reviewer(user):
        return
    if asset.status == "public":
        raise HTTPException(
            status_code=403,
            detail="This media is public. Only a reviewer can edit it now.",
        )


def _require_is_owner(asset: MediaAsset, user: User) -> None:
    """Strictly the owner — unlike every other predicate here, a reviewer is
    not waved through.

    private -> submitted is the one transition the table grants to "owner"
    and nobody else: an admin/manager wanting an asset public can already
    call /review with decision="approve" directly, so letting them submit
    someone else's asset on their behalf grants nothing a workflow needs and
    can queue media with no owner (an Unassigned asset has no one to act on
    a rejection). Same existence-hiding 404 as _require_can_view rather than
    a 403 — a reviewer probing someone else's private asset should not learn
    it exists any more than a stranger would.
    """
    if asset.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Media not found")


def _require_can_delete(asset: MediaAsset, user: User) -> None:
    """Owner may delete only while private; admin/manager always."""
    _require_can_view(asset, user)
    if _is_reviewer(user):
        return
    if asset.status != "private":
        raise HTTPException(
            status_code=403,
            detail="Once media has been submitted or published, an admin must remove it.",
        )


def _refuse_if_in_use(asset: MediaAsset, db: Session, action: str) -> None:
    """Block an action that would break the public site, naming what points here."""
    usage = usage_for_asset(asset, db)
    referenced = {key: value for key, value in usage.items() if value}
    if referenced:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": f"Cannot {action}: this media is still used on the site.",
                # Safe today — get_media_usage returns only ids and strings — but
                # FastAPI json.dumps()s `detail` without jsonable_encoder, so the
                # day someone adds a date to that payload this 409 silently
                # becomes a 500. One call is cheaper than that surprise.
                "usage": jsonable_encoder(referenced),
            },
        )


def _refuse_if_duplicate(db: Session, owner_id: int, checksum: str) -> None:
    """409 if this exact checksum is already in this owner's workspace.

    Advisory by design, not enforced with a unique constraint — see
    migration 31's comment on idx_media_assets_owner_checksum: a unique
    constraint would block a legitimate re-upload after a delete, and
    PostgreSQL treats NULLs as distinct so the "Unassigned" workspace
    would slip through it anyway. That also means this check-then-insert
    is not race-free — two concurrent identical uploads from the same
    user can both pass this SELECT and both land — which is accepted,
    not a bug to "fix" by adding a constraint here.
    """
    duplicate = (
        db.query(MediaAsset)
        .filter(MediaAsset.owner_id == owner_id, MediaAsset.checksum_sha256 == checksum)
        .first()
    )
    if duplicate is None:
        return
    # Starlette's default HTTPException handler json.dumps()s `detail`
    # directly rather than routing it through FastAPI's response
    # pipeline, so it never sees jsonable_encoder — a raw datetime in
    # serialize_asset(duplicate) would otherwise turn this 409 into an
    # unhandled 500 at encode time. Encode here so callers reliably see
    # a 409 with the existing asset attached, not a 500.
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "message": "This file is already in your workspace.",
            "existing": jsonable_encoder(serialize_asset(duplicate)),
        },
    )


# ── Upload ───────────────────────────────────────────────────────────

# int32 bounds, for the same reason owner_id checks them below: int() has no
# size limit, so an absurd digit string parses here and only fails once the
# query executes — an unhandled 500 where a bounds check gives a clean 400.
_INT32 = (-2_147_483_648, 2_147_483_647)


# Projects media may be filed under: approved, and everything after it. Media
# documents work that is happening or has happened. An application still in
# review, sent back or rejected has none — and its name is the applicant's,
# which field staff have no reason to see.
FILEABLE_STATUSES = frozenset(
    {"approved", FUNDED, REPORT_SUBMITTED, REPORT_CHANGES_REQUESTED, COMPLETED}
)


def _resolve_folder(db: Session, raw, *, for_filing: bool = True) -> tuple[Optional[int], Optional[int]]:
    """A folder id from a request -> (proposal id, fundraising project id).

    At most one of the two is set; both None is Unassigned. "f3" is fundraising
    project 3, which always accepts media: it is the donors' project, and
    photos of it are wanted before, during and after the appeal.
    """
    if isinstance(raw, str) and raw.strip()[:1] in ("f", "F"):
        digits = raw.strip()[1:]
        if not digits.isdigit() or not (0 < int(digits) <= _INT32[1]):
            raise HTTPException(status_code=400, detail="project_id must be an integer.")
        fid = int(digits)
        if db.query(FundraisingProject.id).filter(FundraisingProject.id == fid).first() is None:
            raise HTTPException(status_code=404, detail="That project does not exist.")
        return None, fid
    return _resolve_project_id(db, raw, for_filing=for_filing), None


def folder_filter(column_pair: tuple[Optional[int], Optional[int]]):
    """SQL condition for the assets in one folder (not Unassigned)."""
    project_id, fundraising_project_id = column_pair
    if fundraising_project_id is not None:
        return MediaAsset.fundraising_project_id == fundraising_project_id
    return MediaAsset.project_id == project_id


UNASSIGNED_FILTER = (MediaAsset.project_id.is_(None)) & (MediaAsset.fundraising_project_id.is_(None))


def _resolve_project_id(db: Session, raw, *, for_filing: bool = True) -> Optional[int]:
    """Validate a proposal reference from a request, or raise 400/404.

    None and "" both mean "no project" — the Unassigned folder — which is a
    real choice at upload time and the only possible state for everything
    already in the library.

    The project is checked to EXIST rather than trusted: a dangling id would
    create a folder that renders with a blank name and no way to find its
    contents again.

    `for_filing` additionally requires a fileable status. Browsing does not:
    a folder must stay openable for whatever it already holds, whatever has
    happened to the project since.
    """
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return None
    if isinstance(raw, str) and raw.strip().lower() in ("none", "null", "unassigned"):
        return None
    # Only ints and digit strings. bool is an int subclass (JSON `true` would
    # file under project 1) and int(3.7) is 3 — both are silent wrong answers.
    if isinstance(raw, bool) or not isinstance(raw, (int, str)):
        raise HTTPException(status_code=400, detail="project_id must be an integer.")
    try:
        project_id = int(raw)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="project_id must be an integer.")
    if not (_INT32[0] <= project_id <= _INT32[1]):
        raise HTTPException(status_code=400, detail="project_id must be an integer.")
    row = (
        db.query(ProjectProposal.id, ProjectProposal.status)
        .filter(ProjectProposal.id == project_id)
        .first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="That project does not exist.")
    if for_filing and row.status not in FILEABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Media can only be filed under an approved project.",
        )
    return project_id


class ResumableUploadRequest(BaseModel):
    filename: str
    size_bytes: int
    content_type: Optional[str] = None
    # A folder id: a proposal's id, or "f<id>" for a fundraising project.
    project_id: Any = None


@router.post("/uploads", status_code=status.HTTP_201_CREATED)
async def open_resumable_upload(
    payload: ResumableUploadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Declare one photo or video for a resumable upload into Drive.

    The path for field staff on weak connections: no size limit, chunks that
    resume after a cut (see drive_uploads.py). The file lands in the project's
    Drive folder, and the worker turns it into an asset in this workspace,
    waiting for review.
    """
    import drive_uploads
    from routers.drive_uploads import problem_response
    if not drive_uploads.is_available():
        raise HTTPException(status_code=503, detail="Resumable uploads are not available.")
    project_id, fundraising_project_id = _resolve_folder(db, payload.project_id)
    dossier = (db.query(ProjectProposal).filter(ProjectProposal.id == project_id).first()
               if project_id else None)
    fundraising = (db.query(FundraisingProject)
                   .filter(FundraisingProject.id == fundraising_project_id).first()
                   if fundraising_project_id else None)
    try:
        upload, secret = drive_uploads.create_media_upload(
            db, purpose=drive_uploads.PURPOSE_STAFF_MEDIA, dossier=dossier,
            filename=payload.filename, size_bytes=payload.size_bytes,
            declared_content_type=payload.content_type, email=current_user.email,
            owner_user_id=current_user.id, fundraising=fundraising)
    except drive_uploads.UploadProblem as exc:
        return problem_response(exc)
    return {**drive_uploads.serialize(upload), "upload_secret": secret, **drive_uploads.mode()}


@router.get("/imports")
async def list_imports(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Files sent from the field still being prepared, or that failed:
    the caller's own, or everyone's for admins and managers."""
    from models import MediaImport
    query = db.query(MediaImport).filter(MediaImport.status.in_(("pending", "processing", "failed")))
    if not _is_reviewer(current_user):
        query = query.filter(MediaImport.owner_id == current_user.id)
    rows = query.order_by(MediaImport.id.desc()).limit(200).all()
    return {"items": [{"id": r.id, "filename": r.filename, "kind": r.kind, "status": r.status,
                       "error": r.error, "proposal_id": r.proposal_id,
                       "fundraising_project_id": r.fundraising_project_id, "source": r.source,
                       "created_at": r.created_at} for r in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_media(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    tags: Optional[str] = Form(None),
    project_id: Optional[str] = Form(
        None, description="The funded project this documents; blank for none"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Upload one photo or video into the caller's own workspace.

    `project_id` files it under the project it documents. Taken at upload time
    on purpose: asking later means it never gets asked, and an unfiled library
    is the problem this replaces.
    """
    # Validated before a byte is read, so a wrong project id does not cost a
    # staff member their 100 MB video upload.
    resolved_project_id, resolved_fundraising_id = _resolve_folder(db, project_id)
    # Not Form(..., max_length=200): FastAPI turns a Pydantic max_length
    # violation into a 422 with a Pydantic-shaped error body, not the plain
    # 400 this endpoint uses for every other input problem (verified against
    # a throwaway FastAPI app before writing this). A manual check keeps the
    # error shape consistent and, unlike letting it reach db.commit(),
    # catches it before a staff member's 100 MB video upload is thrown away
    # over a VARCHAR(200) title -- PostgreSQL raises DataError there, which
    # the except SQLAlchemyError below reports as a generic 500, and SQLite
    # (this suite's engine) does not enforce column length at all, so this
    # path is otherwise untestable.
    if title is not None and len(title) > 200:
        raise HTTPException(status_code=400, detail="Title is longer than 200 characters.")

    # Cheap, header/filename-only pre-check so an obviously unsupported
    # upload (a .txt file, an unlisted format) 400s before its bytes are
    # even read. This is *not* the security gate — declared type is
    # attacker-controlled — just an early exit; the sniff below is what a
    # spoofed upload actually has to get past.
    quick_media_type = detect_media_type(file.filename, file.content_type)
    if quick_media_type is None:
        hint = unsupported_hint(file.filename, file.content_type)
        raise HTTPException(
            status_code=400,
            detail=hint or "Unsupported file type. Upload an image or a video.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File is larger than the {MAX_MEDIA_UPLOAD_MB} MB limit.",
        )

    # Sniff, compress, strip and checksum the bytes -- the densest and most
    # security-sensitive part of this endpoint, extracted so it can be
    # tested directly with real bytes (see test_media_library_upload.py)
    # instead of only reachable through a full HTTP round trip. See that
    # module's docstring for the order-of-operations invariants it protects
    # (sniff before compress, never store the raw header, unconditional
    # EXIF/GPS stripping, orientation applied before it's discarded).
    try:
        processed = process_upload_bytes(file.content_type, content)
    except ContentTypeMismatch as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    checksum = processed.checksum
    _refuse_if_duplicate(db, current_user.id, checksum)

    # parse_tag_input drops blank entries first: "" and a trailing comma mean
    # "no tags", not "an empty tag" — without it, an upload with no tags at all
    # would 400. validate_tags then only sees things the user actually typed,
    # and is the write-path gate that tells them instead of silently rewriting
    # (normalize_tags stays lenient because it also runs on the read path).
    tag_input = parse_tag_input(tags)
    tag_problems = validate_tags(tag_input)
    if tag_problems:
        raise HTTPException(status_code=400, detail={"tags": tag_problems})

    parsed_tags = normalize_tags(tag_input)
    object_key = build_object_key(current_user.id, file.filename)

    # S3 first, row second: an orphan object is recoverable, a row pointing at
    # nothing is not. Writing to S3 only after the duplicate-checksum check
    # above is what keeps a rejected duplicate from leaving an orphan too —
    # see media_library_upload's module docstring.
    # The untouched upload first: if keeping it fails, the upload fails, and
    # nothing else has been written yet. If the web copy then fails, the
    # original is removed so no object is left with no row pointing at it.
    original_key = store_original(processed, object_key)
    try:
        thumbnail_key = store_processed_upload(processed, object_key)
    except Exception:
        cleanup_upload_artifacts(object_key, None, context="Web copy upload failed",
                                 original_key=original_key)
        raise

    asset = MediaAsset(
        project_id=resolved_project_id,
        fundraising_project_id=resolved_fundraising_id,
        owner_id=current_user.id,
        object_key=object_key,
        # Truncated, not rejected: the caller didn't choose this value (it's
        # whatever the uploading client sent) and it's display-only, so a
        # 400 here would only make them retry the same 100 MB upload for
        # something that isn't their fault. filename is VARCHAR(255); title
        # gets the opposite treatment (an explicit 400, checked near the top
        # of this function) instead, because a title the user *did* type
        # deserves an honest rejection rather than a silent truncation.
        filename=(file.filename or "upload")[:255],
        media_type=processed.media_type,
        content_type=processed.content_type,
        size_bytes=len(processed.content),
        width=processed.width,
        height=processed.height,
        thumbnail_key=thumbnail_key,
        original_key=original_key,
        original_content_type=processed.original_content_type,
        original_size_bytes=len(processed.original_content),
        checksum_sha256=checksum,
        title=(title or None),
        description=(description or None),
        tags=parsed_tags,
        search_text=build_search_text(file.filename, title, description, parsed_tags),
        status="private",
    )

    try:
        db.add(asset)
        db.commit()
        db.refresh(asset)
    except SQLAlchemyError as exc:
        db.rollback()
        # S3 first, row second (see the comment above store_processed_upload()):
        # a failed insert must not leave an object with nothing pointing at it.
        cleanup_upload_artifacts(object_key, thumbnail_key, original_key=original_key)
        logger.error("Could not index uploaded media %s: %s", object_key, exc)
        raise HTTPException(status_code=500, detail="Could not save the uploaded file.") from exc

    return serialize_asset(asset)


# ── Listing ──────────────────────────────────────────────────────────

SORT_FIELDS = {
    "created_at": MediaAsset.created_at,
    "filename": MediaAsset.filename,
    "title": MediaAsset.title,
    "size": MediaAsset.size_bytes,
    "type": MediaAsset.media_type,
}

MEDIA_TYPES = ("image", "video")
STATUSES = ("private", "submitted", "public")


@router.get("")
async def list_media(
    q: Optional[str] = Query(None, description="Match filename, title, description or tags"),
    type: Optional[str] = Query(None, description="image | video"),
    status: Optional[str] = Query(None, description="private | submitted | public"),
    tag: Optional[str] = Query(None, description="Exact tag match"),
    owner_id: Optional[str] = Query(None, description="Admin/manager only; accepts 'unassigned'"),
    project_id: Optional[str] = Query(
        None, description="Folder to show; accepts 'unassigned' for media with no project"),
    sort: str = Query("created_at"),
    order: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(48, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """List the caller's workspace, or every workspace for admins and managers."""
    if sort not in SORT_FIELDS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown sort field. Use one of: {', '.join(sorted(SORT_FIELDS))}",
        )
    if order not in ("asc", "desc"):
        raise HTTPException(status_code=400, detail="order must be 'asc' or 'desc'")

    query = db.query(MediaAsset)

    # Scope first, and structurally: a field-staff query can never widen.
    role = role_of(current_user)
    if role not in MANAGER_ROLES:
        query = query.filter(MediaAsset.owner_id == current_user.id)
    elif owner_id:
        if owner_id == "unassigned":
            query = query.filter(MediaAsset.owner_id.is_(None))
        else:
            try:
                owner_id_int = int(owner_id)
            except ValueError:
                raise HTTPException(status_code=400, detail="owner_id must be an integer or 'unassigned'")
            # int() has no size limit, so an absurdly long digit string
            # parses fine here and the error only surfaces once the query
            # actually executes below -- OverflowError on SQLite, a driver
            # range error on PostgreSQL, either way an unhandled 500 where
            # this sibling (non-numeric) path gives a clean 400. owner_id is
            # a 32-bit Integer column; bounding against that range catches
            # it here instead of waiting for a specific driver to reject it
            # in a specific way.
            if not (-2_147_483_648 <= owner_id_int <= 2_147_483_647):
                raise HTTPException(status_code=400, detail="owner_id must be an integer or 'unassigned'")
            query = query.filter(MediaAsset.owner_id == owner_id_int)

    # The folder. 'unassigned' is a first-class choice, not a missing value:
    # it is where every asset uploaded before projects existed still lives,
    # and the one view from which they can be filed.
    if project_id:
        if project_id == "unassigned":
            query = query.filter(UNASSIGNED_FILTER)
        else:
            # Reuses the shared validator, so a bad id gives the same 400 and
            # a non-existent project the same 404 as it does at upload.
            query = query.filter(folder_filter(_resolve_folder(db, project_id, for_filing=False)))

    # Both helpers escape LIKE metacharacters and hand back the escape character
    # with the pattern — without it, q="%" or tag="%" matches every row, and a
    # trailing backslash behaves differently on PostgreSQL than on SQLite.
    if q:
        found = search_pattern(q)
        if found is not None:
            pattern, escape = found
            query = query.filter(MediaAsset.search_text.ilike(pattern, escape=escape))
    if tag:
        found = tag_filter_pattern(tag)
        if found is None:
            raise HTTPException(status_code=400, detail="tag must not be empty")
        pattern, escape = found
        query = query.filter(MediaAsset.search_text.ilike(pattern, escape=escape))
    if type:
        if type not in MEDIA_TYPES:
            raise HTTPException(status_code=400, detail="type must be 'image' or 'video'")
        query = query.filter(MediaAsset.media_type == type)
    if status:
        if status not in STATUSES:
            raise HTTPException(status_code=400, detail=f"status must be one of: {', '.join(STATUSES)}")
        query = query.filter(MediaAsset.status == status)

    total = query.count()

    column = SORT_FIELDS[sort]
    query = query.order_by(column.asc() if order == "asc" else column.desc())
    # Stable tiebreak so pagination cannot repeat or drop a row.
    query = query.order_by(None).order_by(
        column.asc() if order == "asc" else column.desc(), MediaAsset.id.asc()
    )

    items = query.offset((page - 1) * page_size).limit(page_size).all()

    return {
        "items": [serialize_asset(asset) for asset in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


# ── Workspaces summary (declare before /{asset_id}) ──────────────────

@router.get("/workspaces")
async def list_workspaces(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_manager_or_admin),
):
    """Every staff member's workspace, plus Unassigned if it holds anything.

    Every staff account gets a row even when it holds nothing yet — a workspace
    exists because the person does, and an empty one still has to be selectable
    when a reviewer reassigns legacy media.
    """
    totals = {
        row.owner_id: row
        for row in db.query(
            MediaAsset.owner_id,
            func.count(MediaAsset.id).label("asset_count"),
            func.coalesce(func.sum(MediaAsset.size_bytes), 0).label("total_bytes"),
        ).group_by(MediaAsset.owner_id).all()
    }

    submitted = dict(
        db.query(MediaAsset.owner_id, func.count(MediaAsset.id))
        .filter(MediaAsset.status == "submitted")
        .group_by(MediaAsset.owner_id)
        .all()
    )

    staff = (
        db.query(User)
        .filter(User.role.in_(STAFF_ROLES))
        .all()
    )

    def _row(owner_id, name, email):
        total = totals.get(owner_id)
        return {
            "owner_id": owner_id,
            "owner_name": name,
            "owner_email": email,
            "asset_count": int(total.asset_count) if total else 0,
            "total_bytes": int(total.total_bytes) if total else 0,
            "submitted_count": int(submitted.get(owner_id, 0)),
        }

    workspaces = [_row(user.id, user.name or user.email, user.email) for user in staff]

    # Owners who are no longer staff, plus the owner-less legacy pool.
    known = {user.id for user in staff}
    for owner_id in totals:
        if owner_id is None:
            workspaces.append(_row(None, "Unassigned", None))
        elif owner_id not in known:
            owner = db.query(User).filter(User.id == owner_id).first()
            workspaces.append(_row(
                owner_id,
                (owner.name or owner.email) if owner else f"User {owner_id}",
                owner.email if owner else None,
            ))

    workspaces.sort(key=lambda w: (w["owner_id"] is None, -w["asset_count"], w["owner_name"]))
    return {"workspaces": workspaces}


# ── Project folders (declare before /{asset_id}) ─────────────────────

@router.get("/projects")
async def list_project_folders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """The library as folders, one per project, plus Unassigned.

    A folder is listed when its project is fileable (so an empty one can be
    chosen at upload) or when it already holds media the caller can see (so
    nothing goes missing when a project changes status). Unassigned appears
    only while it holds something: it is a to-do pile, not a destination.

    Counts follow the same scope as the listing. A field-staff member sees
    their own media counted, and the folder totals add up to what the grid
    shows them when they open it.
    """
    counts = db.query(
        MediaAsset.project_id,
        MediaAsset.fundraising_project_id,
        func.count(MediaAsset.id).label("asset_count"),
        func.coalesce(func.sum(
            case((MediaAsset.media_type == "video", 1), else_=0)), 0).label("video_count"),
        func.coalesce(func.sum(
            case((MediaAsset.status == "submitted", 1), else_=0)), 0).label("submitted_count"),
    )
    if role_of(current_user) not in MANAGER_ROLES:
        counts = counts.filter(MediaAsset.owner_id == current_user.id)
    grouped = counts.group_by(MediaAsset.project_id, MediaAsset.fundraising_project_id).all()
    # A file has one folder; should a row ever carry both, the proposal wins,
    # as it does in folder_id_of().
    totals = {row.project_id: row for row in grouped if row.project_id is not None}
    fundraising_totals = {row.fundraising_project_id: row for row in grouped
                          if row.project_id is None and row.fundraising_project_id is not None}
    unassigned = next((row for row in grouped
                       if row.project_id is None and row.fundraising_project_id is None), None)

    holding = list(totals)
    # The name is the current version's: what the project is called now, not
    # what the first draft called it.
    projects = (
        db.query(ProjectProposal.id, ProjectProposal.status, ProjectProposal.project_no,
                 ProposalVersion.project_name)
        .outerjoin(ProposalVersion, ProposalVersion.id == ProjectProposal.current_version_id)
        .filter(
            ProjectProposal.status.in_(FILEABLE_STATUSES)
            | ProjectProposal.id.in_(holding)
        )
        .order_by(ProjectProposal.id.desc())
        .all()
    )

    def _row(total, *, project_id, name, project_status, kind, fileable,
             fundraising_project_id=None, project_no=None):
        asset_count = int(total.asset_count) if total else 0
        video_count = int(total.video_count) if total else 0
        return {
            # What the client sends back as `project_id` to open, upload into
            # or refile to this folder; None for Unassigned.
            "folder_id": (f"f{fundraising_project_id}" if fundraising_project_id is not None
                          else str(project_id) if project_id is not None else None),
            "kind": kind,                                  # proposal | fundraising | None
            # "P7", the project number both kinds share, which also starts
            # its Drive folder's name; None for Unassigned, and for a partner
            # project not yet approved (it has no number).
            "code": code_for(project_no),
            "project_id": project_id,
            "fundraising_project_id": fundraising_project_id,
            "name": name,
            "status": project_status,
            # Whether new media may be filed here. A folder can be listed and
            # not fileable: it holds media from before its project changed.
            "fileable": fileable,
            "asset_count": asset_count,
            "image_count": asset_count - video_count,
            "video_count": video_count,
            "submitted_count": int(total.submitted_count) if total else 0,
        }

    # Fundraising projects: every one, newest first, the ones still on the
    # site before the archived ones. Field staff file their photos here too.
    fundraising = (db.query(FundraisingProject.id, FundraisingProject.title,
                            FundraisingProject.status, FundraisingProject.is_active,
                            FundraisingProject.project_no)
                   .order_by(FundraisingProject.is_active.desc(), FundraisingProject.id.desc())
                   .all())

    folders = [
        _row(fundraising_totals.get(f.id), project_id=None, fundraising_project_id=f.id,
             name=f.title or f"Fundraising project #{f.id}",
             project_status=f.status if f.is_active else "archived",
             kind="fundraising", fileable=True, project_no=f.project_no)
        for f in fundraising
    ] + [
        _row(totals.get(p.id), project_id=p.id, name=p.project_name or f"Project #{p.id}",
             project_status=p.status, kind="proposal",
             fileable=p.status in FILEABLE_STATUSES, project_no=p.project_no)
        for p in projects
    ]
    if unassigned is not None:
        folders.append(_row(unassigned, project_id=None, name="Unassigned", project_status=None,
                            kind=None, fileable=True))
    return {"projects": folders}


# ── Detail and metadata ──────────────────────────────────────────────

class MediaAssetUpdate(BaseModel):
    # Not Field(None, max_length=200): see the identical note on upload's
    # manual title-length check above — a Pydantic max_length violation
    # 422s in FastAPI's own error shape, not the plain 400 every other
    # validation problem on this resource uses. Checked by hand below.
    title: Optional[str] = None
    description: Optional[str] = None
    tags: Optional[list] = None


@router.get("/{asset_id}")
async def get_media_detail(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """One asset, plus where it is used across the public site."""
    asset = _load_asset(db, asset_id)
    _require_can_view(asset, current_user)

    usage = usage_for_asset(asset, db)
    payload = serialize_asset(asset)
    payload["usage"] = usage
    payload["usage_count"] = sum(len(v) for v in usage.values())
    return payload


@router.patch("/{asset_id}")
async def update_media_metadata(
    asset_id: int,
    payload: MediaAssetUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Edit title, description and tags. Status is deliberately not editable here."""
    asset = _load_asset(db, asset_id)
    _require_can_edit(asset, current_user)

    if payload.title is not None and len(payload.title) > 200:
        raise HTTPException(status_code=400, detail="Title is longer than 200 characters.")

    fields = payload.model_dump(exclude_unset=True)
    if "title" in fields:
        asset.title = fields["title"] or None
    if "description" in fields:
        asset.description = fields["description"] or None
    if "tags" in fields:
        # Same write-path gate as upload: without validate_tags() here, PATCH
        # was the one path into this table that let a >MAX_TAGS list or a
        # tag containing TAG_DELIM through, silently rewritten (not
        # rejected) by normalize_tags — exactly what validate_tags' own
        # docstring says that split exists to prevent.
        problems = validate_tags(fields["tags"])
        if problems:
            raise HTTPException(status_code=400, detail={"tags": problems})
        asset.tags = normalize_tags(fields["tags"])

    asset.search_text = build_search_text(
        asset.filename, asset.title, asset.description, asset.tags
    )
    db.commit()
    db.refresh(asset)
    logger.info(
        "Media %s metadata updated by %s (role=%s)",
        asset.id, current_user.email, role_of(current_user),
    )
    return serialize_asset(asset)


class RefileRequest(BaseModel):
    """Move an asset into a project folder, or out of all of them."""
    # Untyped on purpose: the shared validator owns the 400s, so a bad value
    # gets the same plain error here as at upload rather than a Pydantic 422.
    project_id: Any = None


@router.post("/{asset_id}/project")
async def refile_media(
    asset_id: int,
    payload: RefileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """File an asset under a project, or clear it (project_id: null).

    A separate endpoint from PATCH rather than a field on it: PATCH edits what
    a file IS (title, description, tags) and this changes where it LIVES, which
    is the one media operation a reviewer does in bulk while tidying the
    library. Keeping them apart also means the folder cannot be moved by
    accident while someone edits a caption.
    """
    asset = _load_asset(db, asset_id)
    _require_can_edit(asset, current_user)

    previous = (asset.project_id, asset.fundraising_project_id)
    asset.project_id, asset.fundraising_project_id = _resolve_folder(db, payload.project_id)
    db.commit()
    db.refresh(asset)
    if (asset.project_id, asset.fundraising_project_id) != previous:
        # Its Drive copy follows it into the new project's folder.
        drive_mirror.follow_refile(db, asset)
    # The previous folder too, so a mistaken move can be traced and undone.
    logger.info(
        "Media %s refiled from project_id=%s fundraising_project_id=%s to "
        "project_id=%s fundraising_project_id=%s by %s",
        asset.id, previous[0], previous[1], asset.project_id, asset.fundraising_project_id,
        current_user.email,
    )
    return serialize_asset(asset)


class ReassignRequest(BaseModel):
    owner_id: Optional[int] = None


@router.post("/{asset_id}/reassign")
async def reassign_media(
    asset_id: int,
    payload: ReassignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_manager_or_admin),
):
    """Move an asset into another member's workspace.

    Chiefly for backfilled legacy media, which arrives owner-less. A null
    owner_id sends the asset back to the Unassigned workspace. Ownership is
    deliberately not part of PATCH: it is a privileged action, and keeping it on
    its own route keeps the privilege check out of the metadata path.

    Deliberately does not touch `status`: reassigning a public asset leaves
    it public. Reassignment moves who is responsible for an asset, not
    whether reviewers have already approved it for the site.
    """
    asset = _load_asset(db, asset_id)
    previous_owner_id = asset.owner_id

    if payload.owner_id is not None:
        owner = db.query(User).filter(User.id == payload.owner_id).first()
        if owner is None:
            raise HTTPException(status_code=404, detail="No such user")
        if role_of(owner) not in STAFF_ROLES:
            raise HTTPException(
                status_code=400, detail="Only staff accounts can own media."
            )
        # A deactivated account can never log in (get_current_user rejects it),
        # so media parked there is a silent dead end: not in the Unassigned pool,
        # and invisible to the one person nominally responsible for it.
        if not owner.is_active:
            raise HTTPException(
                status_code=400,
                detail="That account is deactivated. Reassign to an active member, "
                       "or leave the media unassigned.",
            )

    asset.owner_id = payload.owner_id
    db.commit()
    db.refresh(asset)
    logger.info(
        "Media %s reassigned from owner_id=%s to owner_id=%s by %s",
        asset.id, previous_owner_id, payload.owner_id, current_user.email,
    )
    return serialize_asset(asset)


# ── Lifecycle ────────────────────────────────────────────────────────

# review_note's column is unbounded Text with no DB constraint backing this
# number (unlike title's VARCHAR(200)) — it exists only because this is a
# staff-writable string returned in every serialization, same reasoning as
# title's cap above, minus a column to point at.
MAX_REVIEW_NOTE_LENGTH = 1000


class ReviewDecision(BaseModel):
    # Literal, not Field(pattern=...): a value outside the three legal
    # decisions 422s at the schema either way, but a regex fails open — a
    # fourth decision added to the pattern later would silently fall into
    # the `else: # unpublish` branch below with no error, and that branch is
    # the one guarding the public/private boundary. Literal fails closed.
    decision: Literal["approve", "reject", "unpublish"]
    note: Optional[str] = None

    @model_validator(mode="after")
    def _reject_must_explain_itself(self):
        # A field-staff member whose photo is bounced with review_note=None
        # has no way to know what to fix before resubmitting. Enforced here,
        # not in the route body, so it fails as a 422 at the schema — the
        # same shape as an unknown `decision` — rather than a 400 after
        # _load_asset has already run.
        if self.decision == "reject" and not (self.note and self.note.strip()):
            raise ValueError("A rejection must include a note explaining why.")
        return self


@router.post("/{asset_id}/submit")
async def submit_for_review(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Owner asks for the asset to be reviewed. It stays private until approved."""
    asset = _load_asset(db, asset_id)
    _require_is_owner(asset, current_user)

    if asset.status != "private":
        raise HTTPException(
            status_code=400,
            detail=f"Only private media can be submitted (this is '{asset.status}').",
        )

    asset.status = "submitted"
    # Clear every trace of a previous decision, not just the note: a
    # reject -> fix -> resubmit cycle must not leave reviewed_at/
    # reviewed_by_id from the rejection behind on a `submitted` row for a
    # review-queue UI to misread as "already decided". Migration 31's
    # partial index on status = 'submitted' says such a queue is coming.
    asset.review_note = None
    asset.reviewed_by_id = None
    asset.reviewed_at = None
    db.commit()
    db.refresh(asset)
    logger.info(
        "Media %s submitted for review by %s (role=%s)",
        asset.id, current_user.email, role_of(current_user),
    )
    return serialize_asset(asset)


@router.post("/{asset_id}/withdraw")
async def withdraw_submission(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Owner pulls a submission back out of the review queue.

    Without this a field worker who uploads something sensitive by mistake and
    submits it has no exit: delete refuses anything but `private`, and both
    reject and unpublish are reviewer-only. The photo would sit visible to every
    admin until someone else acted -- the worst outcome for exactly the content
    this workflow exists to protect.

    Cannot touch a public asset: pulling live media down stays a reviewer call.
    """
    asset = _load_asset(db, asset_id)
    _require_is_owner(asset, current_user)

    if asset.status != "submitted":
        raise HTTPException(
            status_code=400,
            detail=f"Only submitted media can be withdrawn (this is '{asset.status}').",
        )

    asset.status = "private"
    asset.review_note = None
    asset.reviewed_by_id = None
    asset.reviewed_at = None
    db.commit()
    db.refresh(asset)
    logger.info("Media %s withdrawn by %s", asset_id, current_user.email)
    return serialize_asset(asset)


class BulkReviewDecision(ReviewDecision):
    ids: list[int]

    @model_validator(mode="after")
    def _bounded(self):
        if not self.ids:
            raise ValueError("Choose at least one item.")
        if len(self.ids) > 500:
            raise ValueError("At most 500 items at a time.")
        return self


@router.post("/bulk/review")
async def bulk_review_media(
    payload: BulkReviewDecision,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_manager_or_admin),
):
    """The same decision on many items at once: a reviewer clearing the queue.

    Each item follows exactly the rules of the single-item review. An item
    that cannot take the decision (already public, used on the site, gone)
    is reported and skipped; it never stops the others.
    """
    done, skipped = [], []
    for asset_id in dict.fromkeys(payload.ids):          # de-duplicated, order kept
        asset = db.query(MediaAsset).filter(MediaAsset.id == asset_id).first()
        if asset is None:
            skipped.append({"id": asset_id, "reason": "Media not found"})
            continue
        try:
            _apply_review(asset, payload.decision, payload.note, db, current_user)
        except HTTPException as exc:
            db.rollback()
            detail = exc.detail if isinstance(exc.detail, str) else exc.detail.get("message", "Refused")
            skipped.append({"id": asset_id, "reason": detail})
            continue
        done.append(asset_id)
    logger.info("Bulk review (%s) by %s: %d done, %d skipped",
                payload.decision, current_user.email, len(done), len(skipped))
    return {"decision": payload.decision, "done": done, "skipped": skipped}


@router.post("/{asset_id}/review")
async def review_media(
    asset_id: int,
    payload: ReviewDecision,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_manager_or_admin),
):
    """Approve (-> public), reject (-> private + note), or unpublish (-> private)."""
    asset = _load_asset(db, asset_id)
    _apply_review(asset, payload.decision, payload.note, db, current_user)
    logger.info(
        "Media %s reviewed (%s) by %s (role=%s)",
        asset.id, payload.decision, current_user.email, role_of(current_user),
    )
    return serialize_asset(asset)


def _apply_review(asset: MediaAsset, decision: str, note: Optional[str], db: Session,
                  current_user: User) -> None:
    """One review decision on one asset, committed; raises HTTPException if refused."""
    # Not Field(max_length=...) on the model: see the identical note on
    # upload's title check above -- a Pydantic max_length violation 422s in
    # FastAPI's own error shape, not the 400 every other input problem here
    # uses. The reject-needs-a-reason rule above is deliberately the
    # exception (it belongs at the schema, alongside the unknown-decision
    # 422); a length cap is an ordinary input problem, checked by hand.
    if note is not None and len(note) > MAX_REVIEW_NOTE_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Note is longer than {MAX_REVIEW_NOTE_LENGTH} characters.",
        )

    if decision == "approve":
        if asset.status not in ("private", "submitted"):
            raise HTTPException(status_code=400, detail="This media is already public.")
        asset.status = "public"
        asset.review_note = None
    elif decision == "reject":
        if asset.status != "submitted":
            raise HTTPException(status_code=400, detail="Only submitted media can be rejected.")
        asset.status = "private"
        asset.review_note = note
    else:  # unpublish
        if asset.status != "public":
            raise HTTPException(status_code=400, detail="Only public media can be unpublished.")
        _refuse_if_in_use(asset, db, "unpublish")
        asset.status = "private"
        asset.review_note = note

    # No row locking: two simultaneous review calls on the same asset both
    # read the pre-decision status, both pass their checks, and the second
    # commit wins for reviewed_by_id/reviewed_at -- lossy attribution, not a
    # privacy hole. Nothing here turns an asset public without a reviewer
    # explicitly calling this endpoint with decision="approve"; accepted,
    # not a gap to close before Task 9.
    asset.reviewed_by_id = current_user.id
    asset.reviewed_at = datetime.utcnow()
    db.commit()
    db.refresh(asset)


@router.delete("/{asset_id}")
async def delete_media(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_staff),
):
    """Remove an asset. Owners may only delete their own still-private media."""
    asset = _load_asset(db, asset_id)
    _require_can_delete(asset, current_user)

    # Every status, not just public. A legacy asset backfilled by Task 18 can be
    # referenced by live site content while sitting at any status, because the
    # /api/uploads/media/... URL the content tables hold is served straight from
    # S3 and never consults this row.
    _refuse_if_in_use(asset, db, "delete")

    object_key = asset.object_key
    thumbnail_key = asset.thumbnail_key
    original_key = asset.original_key
    drive_file_id = asset.drive_file_id
    # Captured before the commit below: reading current_user.email afterwards
    # would find the instance expired and force a needless re-SELECT just for
    # this log line.
    actor_email = current_user.email
    actor_role = role_of(current_user)

    db.delete(asset)
    db.commit()

    # Row-first, S3-second -- the same rule the upload pipeline's S3-first,
    # row-second order follows, applied at the other end of the asset's
    # life: never let the database claim bytes that aren't there. On create
    # the row must not exist before the object; on delete it must not
    # outlive it. The real justification is asymmetry of consequence, not
    # symmetry of mechanism -- a leftover S3 object is invisible and costs
    # only storage, while a row pointing at missing bytes breaks the listing
    # today and 404s in byte serving on an asset the UI insists still
    # exists.
    #
    # A failed object (or thumbnail) delete here is NOT picked up by
    # cleanup.py's sweep -- cleanup_orphaned_media walks content rows
    # looking for a missing S3 file (row -> file); it has no S3 listing and
    # no awareness of media_assets, so it can never discover an S3 object
    # with no row pointing at it. The only recovery path for that orphan is
    # the ERROR log line below, which names the key.
    cleanup_upload_artifacts(object_key, thumbnail_key, context=f"Deleted media {asset_id}",
                             original_key=original_key)
    # Its copy in the project's Drive folder goes to the Drive trash, where it
    # stays recoverable for 30 days. Best effort, like the S3 cleanup above.
    if drive_file_id:
        drive_mirror.trash_quietly(drive_file_id, db=db, asset_id=asset_id)

    logger.info(
        "Media %s deleted by %s (role=%s)",
        asset_id, actor_email, actor_role,
    )
    return {"message": "Media deleted", "id": asset_id}
