"""Resumable uploads from the portal into a report's Drive folder.

The field teams work on weak, intermittent connections (Gaza among them), so a
file travels in chunks and survives any number of cuts. The browser sends each
chunk to our API; we forward it to a Drive resumable session and answer with
the offset Drive acknowledged. Nothing is written to disk and only one chunk is
held in memory per request.

Why relay rather than let the phone talk to Google directly: the session URI
can write to the file on its own, the portal never hands a storage credential
to a client, and Drive's CORS behaviour for server-created sessions is
unproven. The wire protocol mirrors Google's (`Content-Range: bytes a-b/total`)
so a direct mode stays a client-side switch if a spike ever proves it.

Each upload has its own secret. A portal sign-in lasts 30 minutes; a 2 GB video
on a bad link takes hours. Creating an upload requires a valid sign-in; after
that, the upload's 256-bit secret (shown once, stored hashed) is the only
credential its chunks need, and it can only write this one file.

No size limit: the user's decision. The only gate is the type check, which runs
on the FIRST chunk so a file that is not a photo, video or PDF is refused after
a few hundred KB, not after its last gigabyte.

The whole module raises UploadProblem subclasses carrying an HTTP status and a
message safe to show the team; the router turns them into responses.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta
from typing import Any, Optional

from sqlalchemy.orm import Session

import drive_client
import drive_folders
import log_events as ev
import report_attachments
from logging_config import get_logger, mask_email
from models import (DriveUpload, FundraisingProject, MediaImport, ProjectProposal, ProposalReport,
                    ProposalReportAttachment)
from report_attachments import AttachmentRejected

logger = get_logger(__name__)

PURPOSE_REPORT_ATTACHMENT = "report_attachment"
# Photos and videos from the field, for review and the project's public page:
# from a portal team (project_media) or a staff account (staff_media).
PURPOSE_PROJECT_MEDIA = "project_media"
PURPOSE_STAFF_MEDIA = "staff_media"
MEDIA_PURPOSES = (PURPOSE_PROJECT_MEDIA, PURPOSE_STAFF_MEDIA)

# Drive keeps a resumable session for a week; ours expires a day earlier so we
# never hand out an offset for a session Google has already dropped.
SESSION_LIFETIME = timedelta(days=6)

GRANULE = drive_client.CHUNK_GRANULE            # 256 KiB, Drive's chunk unit
MIN_CHUNK_BYTES = GRANULE
DEFAULT_CHUNK_BYTES = 4 * GRANULE               # 1 MiB: the client's starting size
MAX_CHUNK_BYTES = 32 * GRANULE                  # 8 MiB: the most one request may carry


class UploadProblem(Exception):
    status_code = 400

    def __init__(self, message: str, **extra: Any):
        super().__init__(message)
        self.extra = extra


class UploadNotFound(UploadProblem):
    status_code = 404


class UploadConflict(UploadProblem):
    """Wrong offset, or the upload is no longer open. Carries where it stands."""
    status_code = 409


class UploadRejected(UploadProblem):
    """The file is not something a report may carry."""
    status_code = 400


class UploadGone(UploadProblem):
    """Drive dropped the session; the file must be started again."""
    status_code = 410


class DriveUnavailable(UploadProblem):
    """Drive failed this time; the same chunk can be retried."""
    status_code = 502


# ── Helpers ───────────────────────────────────────────────────────────

def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()


def is_available() -> bool:
    return drive_client.is_enabled()


def mode() -> dict:
    """What the portal needs to pick its uploader."""
    if not is_available():
        return {"mode": "legacy"}
    return {"mode": "drive", "chunk_bytes": DEFAULT_CHUNK_BYTES,
            "min_chunk_bytes": MIN_CHUNK_BYTES, "max_chunk_bytes": MAX_CHUNK_BYTES,
            "granule_bytes": GRANULE}


def serialize(upload: DriveUpload, attachment: Optional[ProposalReportAttachment] = None,
              media_import: Optional[MediaImport] = None) -> dict:
    """What the client may know. Never the session URI, never the secret hash."""
    out = {
        "upload_id": upload.id,
        "status": upload.status,
        "filename": upload.filename,
        "size_bytes": upload.size_bytes,
        "bytes_received": upload.bytes_received,
        "kind": upload.kind,
        "error": upload.error,
        "expires_at": upload.expires_at,
    }
    if attachment is not None:
        import proposal_service
        out["attachment"] = proposal_service.serialize_attachment(attachment)
    if media_import is not None:
        out["media"] = {"id": media_import.id, "status": media_import.status,
                        "kind": media_import.kind, "filename": media_import.filename}
    return out


# ── Creating an upload ────────────────────────────────────────────────

def create_report_upload(
    db: Session, *, dossier: ProjectProposal, report: ProposalReport,
    filename: Optional[str], size_bytes: int, declared_content_type: Optional[str],
    email: Optional[str],
) -> tuple[DriveUpload, str]:
    """Open a Drive session for one file of `report`; return the row and its secret.

    The caller has already checked that the report is open for additions.
    """
    return _open(db, purpose=PURPOSE_REPORT_ATTACHMENT, dossier=dossier, report=report,
                 folder=lambda: drive_folders.ensure_report_folder(db, dossier, report),
                 filename=filename, size_bytes=size_bytes,
                 declared_content_type=declared_content_type, email=email,
                 tags={"report_no": report.report_no})


def create_media_upload(
    db: Session, *, purpose: str, dossier: Optional[ProjectProposal],
    filename: Optional[str], size_bytes: int, declared_content_type: Optional[str],
    email: Optional[str], owner_user_id: Optional[int] = None,
    fundraising: Optional[FundraisingProject] = None,
) -> tuple[DriveUpload, str]:
    """Open a Drive session for one photo or video from the field.

    Into the project's "Photos & videos" folder when there is a project (a
    proposal, or a fundraising project for staff); a staff upload with none
    goes to Website/Media library.
    """
    def folder():
        if dossier is not None:
            drive_folders.ensure_project_folders(db, dossier)
            return dossier.drive_media_folder_id
        if fundraising is not None:
            drive_folders.ensure_fundraising_folders(db, fundraising)
            return fundraising.drive_media_folder_id
        import site_media_store
        return site_media_store.folder_for(db, "Media library")

    return _open(db, purpose=purpose, dossier=dossier, report=None, folder=folder,
                 filename=filename, size_bytes=size_bytes,
                 declared_content_type=declared_content_type, email=email,
                 owner_user_id=owner_user_id,
                 fundraising_project_id=fundraising.id if fundraising is not None else None)


def _open(db: Session, *, purpose: str, dossier: Optional[ProjectProposal],
          report: Optional[ProposalReport], folder, filename: Optional[str], size_bytes: int,
          declared_content_type: Optional[str], email: Optional[str],
          owner_user_id: Optional[int] = None, tags: Optional[dict] = None,
          fundraising_project_id: Optional[int] = None) -> tuple[DriveUpload, str]:
    if not isinstance(size_bytes, int) or isinstance(size_bytes, bool) or size_bytes <= 0:
        raise UploadProblem("That file is empty.")

    name = report_attachments.safe_filename(filename)
    proposal_id = dossier.id if dossier is not None else None
    try:
        folder_id = folder()
        session_uri = drive_client.get_client().start_resumable_upload(
            name=name, parent_id=folder_id,
            content_type=(declared_content_type or "application/octet-stream")[:100],
            size=size_bytes,
            app_properties={"myzakat": "1", "kind": purpose,
                            **({"proposal_id": proposal_id} if proposal_id else {}),
                            **({"fundraising_project_id": str(fundraising_project_id)}
                               if fundraising_project_id else {}),
                            **(tags or {})})
    except drive_client.DriveError as exc:
        db.rollback()
        logger.event(ev.DRIVE_UPLOAD_FAILED, "could not open a Drive upload",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, proposal_id=proposal_id)
        raise DriveUnavailable("The file store is unreachable right now. Please try again in a minute.")

    secret = secrets.token_urlsafe(32)
    now = datetime.utcnow()
    upload = DriveUpload(
        id=uuid.uuid4().hex,
        secret_hash=_hash(secret),
        purpose=purpose,
        proposal_id=proposal_id,
        fundraising_project_id=fundraising_project_id,
        report_id=report.id if report is not None else None,
        owner_user_id=owner_user_id,
        filename=name,
        size_bytes=size_bytes,
        session_uri=session_uri,
        bytes_received=0,
        status="open",
        created_by_email=email,
        created_at=now,
        updated_at=now,
        expires_at=now + SESSION_LIFETIME,
    )
    db.add(upload)
    db.commit()
    db.refresh(upload)
    logger.event(ev.DRIVE_UPLOAD_STARTED, "a file upload into Drive was opened",
                 proposal_id=proposal_id, purpose=purpose,
                 report_no=report.report_no if report is not None else None,
                 size_bytes=size_bytes, upload_id=upload.id, email=mask_email(email))
    return upload, secret


# ── Authenticating a chunk ────────────────────────────────────────────

def authenticate(db: Session, upload_id: str, secret: Optional[str]) -> DriveUpload:
    """The upload, if `secret` is its own. 404 either way it is not, so a
    guessed id learns nothing."""
    upload = None
    if upload_id and len(upload_id) <= 32:
        upload = db.query(DriveUpload).filter(DriveUpload.id == upload_id).first()
    if upload is None or not secret or not hmac.compare_digest(upload.secret_hash, _hash(secret)):
        raise UploadNotFound("Upload not found.")
    return upload


# ── Where it stands ───────────────────────────────────────────────────

def _fail(db: Session, upload: DriveUpload, message: str, exc=None) -> None:
    upload.status = "failed"
    upload.error = message
    upload.session_uri = None
    db.commit()
    logger.event(ev.DRIVE_UPLOAD_FAILED, "a Drive upload was lost",
                 level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                 reason=ev.REASON_DRIVE_ERROR, proposal_id=upload.proposal_id,
                 upload_id=upload.id)


def _attachment(db: Session, upload: DriveUpload) -> Optional[ProposalReportAttachment]:
    if upload.attachment_id is None:
        return None
    return (db.query(ProposalReportAttachment)
            .filter(ProposalReportAttachment.id == upload.attachment_id).first())


def _media_import(db: Session, upload: DriveUpload) -> Optional[MediaImport]:
    if upload.purpose not in MEDIA_PURPOSES or not upload.drive_file_id:
        return None
    return (db.query(MediaImport)
            .filter(MediaImport.drive_file_id == upload.drive_file_id).first())


def _done(db: Session, upload: DriveUpload) -> dict:
    return serialize(upload, _attachment(db, upload), _media_import(db, upload))


def status(db: Session, upload: DriveUpload) -> dict:
    """Where to resume. Asks Drive, which is the authority on what it holds."""
    if upload.status != "open":
        return _done(db, upload)
    if upload.expires_at <= datetime.utcnow():
        _fail(db, upload, "This upload expired. Please send the file again.")
        return serialize(upload)
    try:
        result = drive_client.get_client().upload_status(upload.session_uri, upload.size_bytes)
    except drive_client.DriveSessionGone as exc:
        _fail(db, upload, "This upload expired. Please send the file again.", exc)
        return serialize(upload)
    except drive_client.DriveError as exc:
        raise DriveUnavailable("The file store is unreachable right now. Retrying…") from exc
    if result.complete:
        _finalize(db, upload, result.file)
        return _done(db, upload)
    upload.bytes_received = result.received
    db.commit()
    return serialize(upload)


# ── Receiving a chunk ─────────────────────────────────────────────────

def parse_content_range(header: Optional[str]) -> tuple[int, int, int]:
    """`bytes a-b/total` -> (a, b, total); anything else is a 400."""
    try:
        unit, _, rest = (header or "").strip().partition(" ")
        span, _, total = rest.partition("/")
        first, _, last = span.partition("-")
        start, end, size = int(first), int(last), int(total)
    except ValueError:
        raise UploadProblem("A Content-Range header of the form 'bytes a-b/total' is required.")
    if unit != "bytes" or start < 0 or end < start or size <= end:
        raise UploadProblem("The Content-Range header is not valid.")
    return start, end, size


def receive_chunk(db: Session, upload: DriveUpload, *, start: int, end: int, total: int,
                  data: bytes) -> dict:
    """Validate one chunk, relay it to Drive, record the new offset."""
    if upload.status == "complete":
        # A retried last chunk whose answer was lost: answer it again.
        return _done(db, upload)
    if upload.status != "open":
        raise UploadConflict(upload.error or "This upload is closed.", **serialize(upload))
    if upload.expires_at <= datetime.utcnow():
        _fail(db, upload, "This upload expired. Please send the file again.")
        raise UploadGone(upload.error, **serialize(upload))

    if total != upload.size_bytes:
        raise UploadProblem("This chunk belongs to a file of a different size.")
    if len(data) != end - start + 1:
        raise UploadProblem("The chunk's length does not match its Content-Range.")
    if len(data) > MAX_CHUNK_BYTES:
        raise UploadProblem("Chunks may be at most %d bytes." % MAX_CHUNK_BYTES)
    is_last = end == total - 1
    if not is_last and len(data) % GRANULE:
        raise UploadProblem("Every chunk but the last must be a multiple of %d bytes." % GRANULE)

    if start != upload.bytes_received:
        # Our record may lag Drive's (a response lost on the way back): ask
        # Drive before telling the client it is wrong.
        current = status(db, upload)
        if current["status"] == "complete":
            return current
        if current["status"] != "open" or start != upload.bytes_received:
            raise UploadConflict("Resume from byte %d." % upload.bytes_received, **current)

    if start == 0:
        _check_first_chunk(db, upload, data)

    try:
        result = drive_client.get_client().upload_chunk(upload.session_uri, data, start, total)
    except drive_client.DriveSessionGone as exc:
        _fail(db, upload, "This upload expired. Please send the file again.", exc)
        raise UploadGone(upload.error, **serialize(upload))
    except drive_client.DriveError as exc:
        logger.event(ev.DRIVE_UPLOAD_FAILED, "Drive refused a chunk; the client will retry",
                     level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, proposal_id=upload.proposal_id,
                     upload_id=upload.id, offset=start)
        raise DriveUnavailable("The file store did not take that piece. Retrying…") from exc

    if result.complete:
        _finalize(db, upload, result.file)
        return _done(db, upload)
    upload.bytes_received = result.received
    db.commit()
    return serialize(upload)


def _check_first_chunk(db: Session, upload: DriveUpload, data: bytes) -> None:
    """The type gate, on the first bytes, before any of them reach Drive."""
    try:
        checked = report_attachments.check_attachment(
            filename=upload.filename, declared_content_type=None,
            content=data[:report_attachments.SNIFF_BYTES], size=upload.size_bytes,
            max_bytes=None)
    except AttachmentRejected as exc:
        upload.status = "rejected"
        upload.error = str(exc)
        upload.session_uri = None
        db.commit()
        logger.event(ev.DRIVE_UPLOAD_REJECTED, "a portal upload was not a photo, video or PDF",
                     level=logging.WARNING, proposal_id=upload.proposal_id, upload_id=upload.id)
        raise UploadRejected(str(exc), **serialize(upload))
    if upload.purpose in MEDIA_PURPOSES and checked.kind not in ("image", "video"):
        upload.status = "rejected"
        upload.error = "Only photos and videos can be sent here."
        upload.session_uri = None
        db.commit()
        logger.event(ev.DRIVE_UPLOAD_REJECTED, "a field media upload was not a photo or video",
                     level=logging.WARNING, proposal_id=upload.proposal_id, upload_id=upload.id)
        raise UploadRejected(upload.error, **serialize(upload))
    upload.content_type = checked.content_type
    upload.kind = checked.kind


def _finalize(db: Session, upload: DriveUpload, file: Optional[dict]) -> None:
    """Drive holds the whole file: record it for what it is."""
    if upload.purpose in MEDIA_PURPOSES:
        _finalize_media(db, upload, file or {})
    else:
        _finalize_attachment(db, upload, file or {})


def queue_import(db: Session, *, source: str, upload: DriveUpload, drive_file_id: str,
                 size_bytes: int, owner_id: Optional[int] = None) -> MediaImport:
    """Hand a photo or video in Drive to the worker, for the review queue."""
    row = MediaImport(
        source=source, proposal_id=upload.proposal_id,
        fundraising_project_id=upload.fundraising_project_id, owner_id=owner_id,
        uploaded_by_email=upload.created_by_email, drive_file_id=drive_file_id,
        filename=upload.filename, size_bytes=size_bytes, content_type=upload.content_type,
        kind=upload.kind or "image", status="pending")
    db.add(row)
    return row


def _finalize_media(db: Session, upload: DriveUpload, file: dict) -> None:
    drive_size = int(file.get("size") or upload.size_bytes)
    upload.status = "complete"
    upload.bytes_received = drive_size
    upload.drive_file_id = file.get("id")
    upload.session_uri = None
    queue_import(db, source="staff" if upload.purpose == PURPOSE_STAFF_MEDIA else "portal",
                 upload=upload, drive_file_id=file.get("id"), size_bytes=drive_size,
                 owner_id=upload.owner_user_id)
    db.commit()
    logger.event(ev.DRIVE_UPLOAD_COMPLETED, "a field photo or video landed in Drive",
                 outcome=ev.OUTCOME_SUCCESS, proposal_id=upload.proposal_id,
                 size_bytes=drive_size, kind=upload.kind, upload_id=upload.id,
                 purpose=upload.purpose)


def _finalize_attachment(db: Session, upload: DriveUpload, file: dict) -> ProposalReportAttachment:
    """Drive holds the whole file: record it as a report attachment."""
    drive_size = int(file.get("size") or upload.size_bytes)
    attachment = ProposalReportAttachment(
        report_id=upload.report_id,
        filename=upload.filename,
        object_key=None,
        drive_file_id=file.get("id"),
        content_type=upload.content_type or "application/octet-stream",
        kind=upload.kind or "document",
        size_bytes=drive_size,
    )
    db.add(attachment)
    db.flush()

    upload.status = "complete"
    upload.bytes_received = drive_size
    upload.drive_file_id = file.get("id")
    upload.attachment_id = attachment.id
    upload.session_uri = None
    # A report's photos and videos also go to the review queue, so they can
    # be published on the project's page without being sent twice.
    if attachment.kind in ("image", "video") and file.get("id"):
        queue_import(db, source="portal", upload=upload, drive_file_id=file["id"],
                     size_bytes=drive_size)

    # New evidence: the report is unread again for the admins.
    dossier = db.query(ProjectProposal).filter(ProjectProposal.id == upload.proposal_id).first()
    if dossier is not None:
        dossier.admin_seen_report_id = None
    db.commit()
    db.refresh(attachment)

    report = db.query(ProposalReport).filter(ProposalReport.id == upload.report_id).first()
    logger.event(ev.DRIVE_UPLOAD_COMPLETED, "a portal file landed in Drive",
                 outcome=ev.OUTCOME_SUCCESS, proposal_id=upload.proposal_id,
                 report_no=report.report_no if report else None,
                 size_bytes=drive_size, kind=attachment.kind, upload_id=upload.id)
    logger.event(ev.REPORT_SUBMITTED, "a file was added to a report",
                 proposal_id=upload.proposal_id,
                 report_no=report.report_no if report else None, attachments=1,
                 attachments_offered=1, email=mask_email(upload.created_by_email))
    return attachment


def pending_for_report(db: Session, report_id: int) -> list[DriveUpload]:
    """Uploads still in flight for a report, so a reloaded page can show them."""
    return (db.query(DriveUpload)
            .filter(DriveUpload.report_id == report_id, DriveUpload.status == "open")
            .order_by(DriveUpload.created_at.asc()).all())


def expire_stale(db: Session) -> int:
    """Close uploads whose Drive session can no longer be resumed."""
    rows = (db.query(DriveUpload)
            .filter(DriveUpload.status == "open", DriveUpload.expires_at <= datetime.utcnow())
            .all())
    for upload in rows:
        upload.status = "failed"
        upload.error = "This upload expired. Please send the file again."
        upload.session_uri = None
    if rows:
        db.commit()
    return len(rows)
