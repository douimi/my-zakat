"""Folders staff made by hand in the Drive's root, filed under a project.

Staff sometimes create a folder straight in the Shared Drive's root for work
the site knows nothing about, typically a project that is already done. The
admin page "Drive folders to file" lists them (list_unfiled) and files one
(file_folder), in one of three ways:

  attach  to a partner project or donation appeal, named by its project
          number (P7, shared by both kinds: project_codes.py), that has no
          Drive folder yet. The folder becomes its folder, by id, with no
          layout signature, so the worker's drive_folders.reorganise moves it
          under "1. Projects" and renames it to the convention within a pass
          or two. Its "3. Photos & videos" subfolder is found by name (or the
          older "Photos & videos") or made, and so are the other two.
  merge   into one that already has a folder: the folder moves, whole and
          under its own name, into that record's "3. Photos & videos". One
          Drive call; nothing is lost and there is nothing to resume.
  create  a new donation appeal, status completed, with its own public page
          and the next project number, then attach as above.

Then every photo and video in the folder's tree goes to the media library,
filed under the record: `submitted` (the review queue), or `public` when the
admin ticked "publish right away". scan_pending (worker, and once straight
after the filing) walks the tree and queues media_imports rows, skipping any
file already imported (keyed on the Drive file id); media_imports.py makes the
web copies a few per minute, as for field uploads. The originals stay where
staff put them, and the site never moves or trashes them
(drive_mirror.is_kept_file).

Only folders directly in the root are listed; files directly in the root are
only counted. Never listed: what the site already follows (the category
folders, the website's folders in drive_paths, every project, appeal and
report folder, earlier filings) and any folder the site created itself
(appProperties.myzakat).

Counting and scanning are bounded (depth, folders walked, files), so one huge
folder cannot stall a request or a worker pass.
"""
from __future__ import annotations

import io
import logging
import re
import threading
import time
from collections import OrderedDict, deque
from datetime import date, datetime, timedelta
from typing import Any, Optional

from sqlalchemy.orm import Session

import drive_client
import drive_folders
import log_events as ev
from logging_config import get_logger
from models import (
    DriveFolderFiling, DrivePath, FundraisingProject, MediaAsset, MediaImport, ProjectProposal,
    ProposalReport, ProposalVersion, User,
)
import project_codes
from project_codes import project_code

logger = get_logger(__name__)

# Counting for the list: stop at this many photos and videos per folder ("500+").
COUNT_CAP = 500
# How deep and how wide a tree is walked, for the list and for the import.
MAX_DEPTH = 6
COUNT_FOLDERS_CAP = 40
SCAN_FOLDERS_CAP = 400
# Files queued for import per filing; more than that is reported, not queued.
IMPORT_CAP = 3000
# Root folders counted per listing.
MAX_LISTED = 60
# Drive previews shown per folder card.
SAMPLES_PER_FOLDER = 4
# The listing costs a Drive call per folder walked: kept this long.
LIST_TTL_SECONDS = 120

FILINGS_PER_PASS = 2
MAX_ATTEMPTS = 3
STUCK_AFTER = timedelta(minutes=30)

# A thumbnail made here, when Drive has none, from photos up to this size.
THUMBNAIL_FROM_PHOTO_MAX_BYTES = 15 * 1024 * 1024
THUMBNAIL_CACHE_SIZE = 300

IMPORT_SOURCE = "drive_folder"

# Set by tests; the scan straight after a filing opens its own session.
session_factory = None


class FilingProblem(Exception):
    """Refused, with a message for staff. `extra` goes into the JSON reply."""

    def __init__(self, status: int, message: str, **extra: Any):
        super().__init__(message)
        self.status = status
        self.message = message
        self.extra = extra


# ── What a file is ────────────────────────────────────────────────────

def media_kind(mime: Optional[str]) -> Optional[str]:
    """"image", "video", or None for anything the media library does not take."""
    mime = (mime or "").lower()
    if mime.startswith("image/") and mime != "image/svg+xml":
        return "image"
    if mime.startswith("video/"):
        return "video"
    return None


def _is_folder(item: dict) -> bool:
    return item.get("mimeType") == drive_client.FOLDER_MIME


def _media_in_tree(client, folder_id: str, *, file_cap: int,
                   folder_cap: int) -> tuple[list[tuple[str, dict]], bool]:
    """Photos and videos anywhere under `folder_id`, breadth first.

    Returns ([(kind, item)], complete). `complete` is False when a cap
    stopped the walk: too many files, too many folders, or too deep.
    """
    found: list[tuple[str, dict]] = []
    queue = deque([(folder_id, 0)])
    seen = {folder_id}
    walked = 0
    complete = True
    while queue:
        if walked >= folder_cap:
            return found, False
        current, depth = queue.popleft()
        walked += 1
        for item in client.list_folder(current):
            if _is_folder(item):
                if depth + 1 > MAX_DEPTH:
                    complete = False
                elif item["id"] not in seen:
                    seen.add(item["id"])
                    queue.append((item["id"], depth + 1))
                continue
            kind = media_kind(item.get("mimeType"))
            if kind is None:
                continue
            found.append((kind, item))
            if len(found) >= file_cap:
                return found, False
    return found, complete


# ── What the site already follows ─────────────────────────────────────

def tracked_folder_ids(db: Session) -> set[str]:
    """Every Drive folder id the site records anywhere."""
    ids: set[str] = set()
    for (folder_id,) in db.query(DrivePath.folder_id).all():
        ids.add(folder_id)
    for row in db.query(ProjectProposal.drive_folder_id, ProjectProposal.drive_media_folder_id,
                        ProjectProposal.drive_reports_folder_id,
                        ProjectProposal.drive_agreement_folder_id).all():
        ids.update(row)
    for row in db.query(FundraisingProject.drive_folder_id,
                        FundraisingProject.drive_media_folder_id,
                        FundraisingProject.drive_reports_folder_id,
                        FundraisingProject.drive_agreement_folder_id).all():
        ids.update(row)
    for (folder_id,) in db.query(ProposalReport.drive_folder_id).all():
        ids.add(folder_id)
    for (folder_id,) in db.query(DriveFolderFiling.folder_id).all():
        ids.add(folder_id)
    ids.discard(None)
    return ids


def _reserved_names() -> set[str]:
    """Names the site adopts by name in the root: never someone's loose folder."""
    import site_media_store
    return (set(drive_folders.CATEGORY_FOLDER_NAMES.values())
            | set(drive_folders.LEGACY_CATEGORY_FOLDER_NAMES.values())
            | {site_media_store.WEBSITE_FOLDER_NAME, site_media_store.LEGACY_WEBSITE_FOLDER_NAME})


def _made_by_site(item: dict) -> bool:
    return str((item.get("appProperties") or {}).get("myzakat") or "") == "1"


# ── The list ──────────────────────────────────────────────────────────

_cache_lock = threading.Lock()
_cache: dict[str, Any] = {"at": 0.0, "data": None}
# file id -> (folder id, kind, size): the previews the list showed, the only
# files whose thumbnail the API hands out.
_previewable: dict[str, tuple[str, str, int]] = {}
_thumbnails: "OrderedDict[str, bytes]" = OrderedDict()


def reset_cache() -> None:
    with _cache_lock:
        _cache.update({"at": 0.0, "data": None})
        _previewable.clear()
        _thumbnails.clear()


def _folder_entry(client, item: dict) -> dict:
    entry = {
        "id": item["id"],
        "name": item.get("name") or "(no name)",
        "created_time": item.get("createdTime"),
        "modified_time": item.get("modifiedTime"),
        "web_view_link": item.get("webViewLink")
                         or "https://drive.google.com/drive/folders/%s" % item["id"],
        "images": 0, "videos": 0, "more": False, "samples": [], "error": None,
    }
    try:
        media, complete = _media_in_tree(client, item["id"], file_cap=COUNT_CAP,
                                         folder_cap=COUNT_FOLDERS_CAP)
    except Exception as exc:
        logger.event(ev.DRIVE_SYNC_FAILED, "could not count a Drive folder's photos and videos",
                     level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, folder="unfiled")
        entry["error"] = "Could not look inside this folder just now."
        return entry
    entry["images"] = sum(1 for kind, _ in media if kind == "image")
    entry["videos"] = sum(1 for kind, _ in media if kind == "video")
    entry["more"] = not complete
    for kind, file in media:
        if len(entry["samples"]) >= SAMPLES_PER_FOLDER:
            break
        if file.get("thumbnailLink") or kind == "image":
            entry["samples"].append({"file_id": file["id"], "name": file.get("name"), "kind": kind,
                                     "size": int(file.get("size") or 0)})
    return entry


def _build_listing(db: Session) -> dict:
    client = drive_client.get_client()
    root = drive_client.root_folder_id()
    tracked = tracked_folder_ids(db)
    reserved = _reserved_names()
    children = client.list_folder(root)
    loose_files = sum(1 for item in children if not _is_folder(item))
    candidates = [item for item in children
                  if _is_folder(item) and item["id"] not in tracked
                  and item.get("name") not in reserved and not _made_by_site(item)]
    folders = [_folder_entry(client, item) for item in candidates[:MAX_LISTED]]
    return {"folders": folders, "loose_files": loose_files,
            "not_counted": max(0, len(candidates) - MAX_LISTED),
            "checked_at": datetime.utcnow().isoformat() + "Z"}


def list_unfiled(db: Session, *, refresh: bool = False) -> dict:
    """The folders to file, newest listing within LIST_TTL_SECONDS.

    Raises drive_client.DriveError when Drive cannot be read.
    """
    if not drive_client.is_enabled():
        return {"enabled": False, "folders": [], "loose_files": 0, "not_counted": 0,
                "checked_at": None, "targets": [], "recent": []}
    with _cache_lock:
        fresh = (_cache["data"] is not None and not refresh
                 and time.monotonic() - _cache["at"] < LIST_TTL_SECONDS)
        data = _cache["data"] if fresh else None
    # Every target needs its project number: it is how staff name it (catch-up;
    # normally given at creation and approval already).
    project_codes.number_missing(db)
    if data is None:
        data = _build_listing(db)
        with _cache_lock:
            _cache.update({"at": time.monotonic(), "data": data})
            _previewable.clear()
            for folder in data["folders"]:
                for sample in folder["samples"]:
                    _previewable[sample["file_id"]] = (folder["id"], sample["kind"], sample["size"])
    # Whatever was filed since the listing (here or in another process) drops out.
    tracked = tracked_folder_ids(db)
    folders = [f for f in data["folders"] if f["id"] not in tracked]
    return {**data, "enabled": True, "folders": folders,
            "targets": filing_targets(db), "recent": recent_filings(db)}


def _cached_counts(folder_id: str) -> Optional[dict]:
    with _cache_lock:
        data = _cache["data"]
    for folder in (data or {}).get("folders", []):
        if folder["id"] == folder_id and not folder.get("error"):
            return folder
    return None


def thumbnail(file_id: str) -> Optional[bytes]:
    """A small JPEG or PNG of a file the list showed, or None.

    Drive's own preview when it has one (photos and most videos); otherwise,
    for a photo of reasonable size, one made here. Kept in memory.
    """
    with _cache_lock:
        known = _previewable.get(file_id)
        cached = _thumbnails.get(file_id)
    if known is None:
        return None
    if cached is not None:
        return cached
    _folder_id, kind, size = known
    client = drive_client.get_client()
    data = None
    try:
        data = client.thumbnail_bytes(file_id)
    except Exception as exc:
        logger.warning("Drive preview unavailable for %s: %s", file_id, exc)
    if data is None and kind == "image" and 0 < size <= THUMBNAIL_FROM_PHOTO_MAX_BYTES:
        try:
            from PIL import Image
            with Image.open(io.BytesIO(client.download(file_id))) as image:
                image = image.convert("RGB")
                image.thumbnail((480, 480))
                out = io.BytesIO()
                image.save(out, "JPEG", quality=80)
                data = out.getvalue()
        except Exception as exc:
            logger.warning("Could not make a preview of %s: %s", file_id, exc)
    if data is not None:
        with _cache_lock:
            _thumbnails[file_id] = data
            while len(_thumbnails) > THUMBNAIL_CACHE_SIZE:
                _thumbnails.popitem(last=False)
    return data


# ── What a folder can be filed under ──────────────────────────────────

def filing_targets(db: Session) -> list[dict]:
    """Partner projects from approval on, and every donation appeal, for the
    picker. `code`: its project number, "P7", what attach_to names.
    `has_folder`: already has its own Drive folder (merge only)."""
    out = []
    rows = (db.query(ProjectProposal, ProposalVersion.project_name)
            .outerjoin(ProposalVersion, ProposalVersion.id == ProjectProposal.current_version_id)
            .filter(ProjectProposal.status.in_(drive_folders.FOLDER_STATUSES))
            .order_by(ProjectProposal.id.desc()).all())
    for dossier, name in rows:
        out.append({"kind": "proposal", "id": dossier.id, "code": project_code(dossier),
                    "name": name or "Project %d" % dossier.id, "status": dossier.status,
                    "has_folder": bool(dossier.drive_folder_id)})
    for project in db.query(FundraisingProject).order_by(FundraisingProject.id.desc()).all():
        out.append({"kind": "fundraising", "id": project.id,
                    "code": project_code(project), "name": project.title,
                    "status": project.status, "has_folder": bool(project.drive_folder_id)})
    return out


def _filing_summary(db: Session, filing: DriveFolderFiling) -> dict:
    counts = _import_counts(db, filing.id)
    if filing.proposal_id:
        record = db.query(ProjectProposal).filter(ProjectProposal.id == filing.proposal_id).first()
    elif filing.fundraising_project_id:
        record = (db.query(FundraisingProject)
                  .filter(FundraisingProject.id == filing.fundraising_project_id).first())
    else:
        record = None
    code = project_code(record)
    return {
        "id": filing.id, "folder_id": filing.folder_id, "folder_name": filing.folder_name,
        "action": filing.action, "code": code, "status": filing.status,
        "publish": filing.publish, "images_queued": filing.images_queued,
        "videos_queued": filing.videos_queued, "skipped": filing.skipped, "error": filing.error,
        "imports": counts, "created_at": filing.created_at,
    }


def _import_counts(db: Session, filing_id: int) -> dict:
    from sqlalchemy import func
    rows = (db.query(MediaImport.status, func.count(MediaImport.id))
            .filter(MediaImport.filing_id == filing_id)
            .group_by(MediaImport.status).all())
    out = {"pending": 0, "processing": 0, "done": 0, "failed": 0}
    out.update({status: n for status, n in rows})
    return out


def recent_filings(db: Session, limit: int = 10) -> list[dict]:
    rows = (db.query(DriveFolderFiling).order_by(DriveFolderFiling.id.desc()).limit(limit).all())
    return [_filing_summary(db, f) for f in rows]


# ── Filing ────────────────────────────────────────────────────────────

def parse_code(code: str) -> int:
    """"P7" (or "p7", "7") -> 7, the project number."""
    number = project_codes.parse_code(code)
    if number is None:
        raise FilingProblem(400, "Give a project code such as P7.")
    return number


def _loose_folder(db: Session, client, folder_id: str) -> dict:
    """The folder, checked to still be a loose folder in the root."""
    try:
        meta = client.get_file(folder_id)
    except drive_client.DriveError as exc:
        if exc.status == 404:
            raise FilingProblem(404, "This folder is no longer in the Drive. Refresh the list.")
        raise
    if not _is_folder(meta) or meta.get("trashed"):
        raise FilingProblem(404, "This folder is no longer in the Drive. Refresh the list.")
    if folder_id in tracked_folder_ids(db) or _made_by_site(meta):
        raise FilingProblem(409, "This folder is already filed. Refresh the list.")
    if drive_client.root_folder_id() not in (meta.get("parents") or []):
        raise FilingProblem(409, "This folder is no longer at the top of the Drive. Refresh the list.")
    return meta


def _unique_slug(db: Session, title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:150] or "project"
    slug, n = base, 2
    while db.query(FundraisingProject.id).filter(FundraisingProject.slug == slug).first():
        slug = "%s-%d" % (base, n)
        n += 1
    return slug


def _clean_create(create: dict) -> dict:
    title = " ".join(str(create.get("title") or "").split())
    short = str(create.get("short_description") or "").strip()
    location = " ".join(str(create.get("location") or "").split()) or None
    if not title:
        raise FilingProblem(400, "Give the project a title.")
    if len(title) > 200:
        raise FilingProblem(400, "The title is longer than 200 characters.")
    if not short:
        raise FilingProblem(400, "Add a short description: it is the first thing donors read.")
    if location and len(location) > 200:
        raise FilingProblem(400, "The place is longer than 200 characters.")
    completed_on = create.get("completed_on")
    if isinstance(completed_on, str) and completed_on.strip():
        try:
            completed_on = date.fromisoformat(completed_on.strip()[:10])
        except ValueError:
            raise FilingProblem(400, "The completion date is not a date.")
    elif not isinstance(completed_on, date):
        completed_on = None
    if completed_on and completed_on > date.today():
        raise FilingProblem(400, "The completion date is in the future.")
    spent = create.get("spent_usd")
    spent_cents = 0
    if spent not in (None, ""):
        try:
            spent_cents = int(round(float(spent) * 100))
        except (TypeError, ValueError):
            raise FilingProblem(400, "The amount spent is not a number.")
        if spent_cents < 0 or spent_cents > 2_000_000_000:
            raise FilingProblem(400, "The amount spent is out of range.")
    return {"title": title, "short_description": short, "location": location,
            "completed_on": completed_on, "spent_cents": spent_cents}


def _adopt_media_subfolder(client, folder_id: str, names: tuple[str, ...]) -> Optional[str]:
    """A "Photos & videos" staff may already have made inside their folder."""
    for name in names:
        try:
            found = client.find_folder(name, folder_id)
        except Exception:
            return None
        if found is not None:
            return found["id"]
    return None


def _claim_folder(db: Session, model, record_id: int, folder_id: str, media_id: Optional[str]) -> bool:
    """Record the folder on the row, only if it still has none."""
    values = {"drive_folder_id": folder_id, "drive_folder_applied": None}
    if media_id:
        values["drive_media_folder_id"] = media_id
    taken = (db.query(model)
             .filter(model.id == record_id, model.drive_folder_id.is_(None))
             .update(values, synchronize_session=False))
    return taken == 1


def _ensure_subfolders_quietly(db: Session, record) -> None:
    """Make what is missing now; on failure the worker makes it later."""
    try:
        if isinstance(record, ProjectProposal):
            drive_folders.ensure_project_folders(db, record)
        else:
            drive_folders.ensure_fundraising_folders(db, record)
    except Exception as exc:
        db.rollback()
        logger.event(ev.DRIVE_SYNC_FAILED, "could not make the subfolders of a filed Drive folder",
                     level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, folder="filed")


def _record_label(db: Session, record) -> tuple[str, str]:
    """(category folder name, "<code> — <name>") as the layout names it."""
    category = drive_folders.CATEGORY_FOLDER_NAMES[drive_folders.PROJECTS_KEY]
    if isinstance(record, ProjectProposal):
        return (category, drive_folders.project_folder_name(record, drive_folders._project_name(db, record)))
    return (category, drive_folders.fundraising_folder_name(record))


def _plural(n: int, one: str, many: str, more: bool = False) -> str:
    return "%d%s %s" % (n, "+" if more else "", one if n == 1 else many)


def file_folder(db: Session, folder_id: str, *, admin: User, attach_to: Optional[str] = None,
                merge: bool = False, create: Optional[dict] = None,
                publish: bool = False) -> tuple[DriveFolderFiling, dict]:
    """File one loose folder. Returns (filing, what to tell staff).

    Raises FilingProblem (refused, with a message) or drive_client.DriveError.
    """
    if not drive_client.is_enabled():
        raise FilingProblem(503, "Google Drive is not connected on this site.")
    if bool(attach_to) == bool(create):
        raise FilingProblem(400, "Choose one: attach to an existing project, or create one.")
    client = drive_client.get_client()
    meta = _loose_folder(db, client, folder_id)
    folder_name = (meta.get("name") or "(no name)")[:255]

    record = None
    action = "attach"
    if attach_to:
        number = parse_code(attach_to)
        code = project_codes.code_for(number)
        record = project_codes.find_by_number(db, number)
        if record is None:
            raise FilingProblem(404, "There is no project %s." % code)
        if (isinstance(record, ProjectProposal)
                and record.status not in drive_folders.FOLDER_STATUSES):
            raise FilingProblem(409, "%s is not approved yet. Only approved partner projects "
                                     "have a Drive folder." % code)
        if record.drive_folder_id:
            if not merge:
                _category, label = _record_label(db, record)
                media_name = drive_folders.PROJECT_MEDIA_FOLDER_NAME
                raise FilingProblem(
                    409, "%s already has its own Drive folder. You can move this folder into "
                         "its \"%s\" instead: nothing is renamed or lost." % (code, media_name),
                    reason="has_folder", code=code, merge_into="%s/%s" % (label, media_name))
            action = "merge"
    else:
        fields = _clean_create(create or {})
        record = FundraisingProject(
            title=fields["title"], slug=_unique_slug(db, fields["title"]),
            short_description=fields["short_description"],
            # A finished appeal has no goal to reach: the amount spent is
            # shown as fully raised, and without one no progress bar at all.
            goal_cents=fields["spent_cents"], spent_cents=fields["spent_cents"],
            currency="USD", status="completed", is_active=True,
            location=fields["location"], completed_on=fields["completed_on"],
            created_by=admin.id)
        db.add(record)
        project_codes.ensure_project_no(db, record)     # a new project: the next number
        db.commit()
        db.refresh(record)
        action = "create"

    proposal = isinstance(record, ProjectProposal)
    code = project_code(record)
    media_names = (drive_folders.PROJECT_MEDIA_FOLDER_NAME,
                   drive_folders.LEGACY_APPEAL_MEDIA_FOLDER_NAME)
    if action == "merge":
        try:
            if proposal:
                drive_folders.ensure_project_folders(db, record)
            else:
                drive_folders.ensure_fundraising_folders(db, record)
            client.move(folder_id, record.drive_media_folder_id)
        except drive_client.DriveError:
            db.rollback()
            raise
        category, label = _record_label(db, record)
        media_name = drive_folders.PROJECT_MEDIA_FOLDER_NAME
        destination = "%s/%s/%s/%s" % (category, label, media_name, folder_name)
    else:
        media_id = _adopt_media_subfolder(client, folder_id, media_names)
        if not _claim_folder(db, type(record), record.id, folder_id, media_id):
            db.rollback()
            raise FilingProblem(409, "%s got its own Drive folder a moment ago. "
                                     "Try again to move this folder into it." % code)
        db.commit()
        db.refresh(record)
        _ensure_subfolders_quietly(db, record)
        category, label = _record_label(db, record)
        destination = "%s/%s" % (category, label)

    filing = DriveFolderFiling(
        folder_id=folder_id, folder_name=folder_name, action=action,
        proposal_id=record.id if proposal else None,
        fundraising_project_id=None if proposal else record.id,
        publish=bool(publish), status="pending", created_by_id=admin.id)
    db.add(filing)
    db.commit()
    db.refresh(filing)

    counts = _cached_counts(folder_id)
    with _cache_lock:
        _cache.update({"at": 0.0})      # the next list is fresh
    logger.event(ev.DRIVE_FOLDER_FILED, "a folder from the Drive's root was filed under a project",
                 outcome=ev.OUTCOME_SUCCESS, step="filed", action=action, code=code,
                 filing_id=filing.id, publish=bool(publish),
                 images=counts["images"] if counts else None,
                 videos=counts["videos"] if counts else None)

    if action == "merge":
        moved = "The folder was moved into %s." % destination.rsplit("/", 1)[0]
    else:
        moved = "The folder will be moved to %s within a few minutes." % destination
    where = "published on its page" if publish else "for review"
    if counts and (counts["images"] or counts["videos"]):
        files = " and ".join(p for p in (
            _plural(counts["images"], "photo", "photos", counts["more"]) if counts["images"] else "",
            _plural(counts["videos"], "video", "videos", counts["more"]) if counts["videos"] else "",
        ) if p)
        imported = "%s will be imported %s." % (files[0].upper() + files[1:], where)
    elif counts:
        imported = "There are no photos or videos in it to import."
    else:
        imported = "Its photos and videos will be imported %s." % where
    page = ("/projects/%s" % record.slug) if not proposal else ("/completed-projects/%d" % record.id)
    outcome = {
        "action": action, "code": code, "kind": "proposal" if proposal else "fundraising",
        "record_id": record.id, "title": label.split(" — ", 1)[-1] if " — " in label else label,
        "destination": destination, "publish": bool(publish), "public_page": page,
        "images": counts["images"] if counts else None,
        "videos": counts["videos"] if counts else None,
        "more": bool(counts and counts["more"]),
        "message": "%s %s" % (moved, imported),
    }
    return filing, outcome


# ── Import (worker) ───────────────────────────────────────────────────

def _already_imported(db: Session, file_ids: list[str]) -> set[str]:
    found: set[str] = set()
    for start in range(0, len(file_ids), 500):
        chunk = file_ids[start:start + 500]
        found.update(i for (i,) in db.query(MediaImport.drive_file_id)
                     .filter(MediaImport.drive_file_id.in_(chunk)).all())
        found.update(i for (i,) in db.query(MediaAsset.drive_file_id)
                     .filter(MediaAsset.drive_file_id.in_(chunk)).all())
    return found


def scan_one(db: Session, filing: DriveFolderFiling) -> bool:
    """Queue the folder's photos and videos for import. True when done."""
    filing_id = filing.id
    try:
        if filing.proposal_id is None and filing.fundraising_project_id is None:
            filing.status = "failed"
            filing.error = "The project this folder was filed under has been deleted."
            db.commit()
            return False
        media, complete = _media_in_tree(drive_client.get_client(), filing.folder_id,
                                         file_cap=IMPORT_CAP, folder_cap=SCAN_FOLDERS_CAP)
        known = _already_imported(db, [item["id"] for _kind, item in media])
        # Queued by an earlier scan of this same filing: neither new nor skipped.
        own = {i for (i,) in db.query(MediaImport.drive_file_id)
               .filter(MediaImport.filing_id == filing_id).all()}
        creator = (db.query(User).filter(User.id == filing.created_by_id).first()
                   if filing.created_by_id else None)
        images = videos = skipped = 0
        for kind, item in media:
            if item["id"] in own:
                continue
            if item["id"] in known:
                skipped += 1
                continue
            known.add(item["id"])
            db.add(MediaImport(
                source=IMPORT_SOURCE, proposal_id=filing.proposal_id,
                fundraising_project_id=None if filing.proposal_id else filing.fundraising_project_id,
                owner_id=filing.created_by_id,
                uploaded_by_email=creator.email if creator else None,
                drive_file_id=item["id"], filename=(item.get("name") or "file")[:255],
                size_bytes=int(item.get("size") or 0), content_type=item.get("mimeType"),
                kind=kind, status="pending", publish=filing.publish, filing_id=filing_id))
            if kind == "image":
                images += 1
            else:
                videos += 1
        filing.images_queued = (filing.images_queued or 0) + images
        filing.videos_queued = (filing.videos_queued or 0) + videos
        filing.skipped = skipped
        filing.status = "done"
        filing.error = None if complete else (
            "This folder is very large: only the first %d photos and videos (or %d subfolders, "
            "%d levels deep) were imported." % (IMPORT_CAP, SCAN_FOLDERS_CAP, MAX_DEPTH))
        db.commit()
    except Exception as exc:
        db.rollback()
        filing = db.query(DriveFolderFiling).filter(DriveFolderFiling.id == filing_id).first()
        last = filing.attempts >= MAX_ATTEMPTS
        filing.status = "failed" if last else "pending"
        filing.error = ("Google Drive could not be read. %s" %
                        ("Ask a developer to look at the logs." if last else "Trying again shortly."))
        db.commit()
        logger.event(ev.DRIVE_SYNC_FAILED, "could not read a filed Drive folder's photos and videos",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, filing_id=filing_id, attempts=filing.attempts)
        return False
    logger.event(ev.DRIVE_FOLDER_FILED, "a filed Drive folder's photos and videos were queued",
                 outcome=ev.OUTCOME_SUCCESS, step="scanned", filing_id=filing_id,
                 images=images, videos=videos, skipped=skipped, complete=complete)
    return True


def _claim(db: Session, filing_id: int) -> bool:
    taken = (db.query(DriveFolderFiling)
             .filter(DriveFolderFiling.id == filing_id, DriveFolderFiling.status == "pending")
             .update({"status": "scanning", "attempts": DriveFolderFiling.attempts + 1,
                      "updated_at": datetime.utcnow()}, synchronize_session=False))
    db.commit()
    return taken == 1


def scan_pending(db: Session, limit: int = FILINGS_PER_PASS) -> int:
    """One worker step: queue the imports of up to `limit` filed folders."""
    if not drive_client.is_enabled():
        return 0
    stuck_before = datetime.utcnow() - STUCK_AFTER
    (db.query(DriveFolderFiling)
     .filter(DriveFolderFiling.status == "scanning", DriveFolderFiling.updated_at < stuck_before)
     .update({"status": "pending"}, synchronize_session=False))
    db.commit()
    ids = [i for (i,) in db.query(DriveFolderFiling.id)
           .filter(DriveFolderFiling.status == "pending")
           .order_by(DriveFolderFiling.id).limit(limit).all()]
    done = 0
    for filing_id in ids:
        if not _claim(db, filing_id):
            continue
        filing = db.query(DriveFolderFiling).filter(DriveFolderFiling.id == filing_id).first()
        if scan_one(db, filing):
            done += 1
    return done


def scan_after_filing(filing_id: int) -> None:
    """Background task after a filing: queue its imports now, not at the next
    worker pass. Own session; never raises (the worker retries)."""
    if session_factory is not None:
        db = session_factory()
    else:
        from database import SessionLocal
        db = SessionLocal()
    try:
        if _claim(db, filing_id):
            filing = db.query(DriveFolderFiling).filter(DriveFolderFiling.id == filing_id).first()
            scan_one(db, filing)
    except Exception as exc:
        db.rollback()
        logger.warning("Scan straight after filing %s did not run: %s", filing_id, exc)
    finally:
        db.close()
