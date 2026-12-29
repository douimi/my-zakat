"""Turn photos and videos from the field into media library assets.

A field team (portal) or a field staff member uploads a photo or video
straight into the project's Drive folder (drive_uploads.py). That leaves a
`media_imports` row. The worker (marketing/queue.py: import_field_media) picks
pending rows here, one at a time, and for each:

  1. streams the original from Drive to a temporary file (never all in memory:
     a field video can be several gigabytes);
  2. makes the web copy: photos re-encoded and stripped of their metadata (GPS
     included) by the same pipeline as a normal upload; videos transcoded by
     ffmpeg, from file to file, to H.264 at most 1080p, plus a thumbnail;
  3. stores the web copy and thumbnail (s3_service: Drive or MinIO) and creates
     the MediaAsset, filed under the project, `submitted` — in the reviewers'
     queue, never public on its own. The original stays in Drive; the asset
     points at it (drive_file_id), so nothing is copied twice.

A row that fails is retried twice more, then left `failed` with its reason,
which the portal and the admin show. A row stuck in `processing` (the worker
died mid-way) is picked up again after two hours.
"""
from __future__ import annotations

import hashlib
import logging
import os
import shutil
import subprocess
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

import drive_client
import log_events as ev
from logging_config import get_logger
from models import MediaAsset, MediaImport

logger = get_logger(__name__)

MAX_ATTEMPTS = 3
STUCK_AFTER = timedelta(hours=2)
VIDEO_TIMEOUT_SECONDS = 45 * 60
VIDEO_MAX_HEIGHT = 1080


class ImportFailed(Exception):
    """A reason safe to show the uploader and the reviewers."""


def _download_to(path: str, file_id: str) -> None:
    with open(path, "wb") as out:
        for piece in drive_client.get_client().iter_content(file_id):
            out.write(piece)


def _object_key(row: MediaImport, ext: str) -> str:
    now = datetime.now(timezone.utc)
    owner = row.owner_id or "field"
    return f"workspaces/{owner}/{now:%Y}/{now:%m}/{uuid.uuid4().hex}{ext}"


def _transcode(src: str, dst: str) -> None:
    """H.264/AAC MP4, at most 1080 lines high, ready to stream (faststart)."""
    cmd = ["ffmpeg", "-nostdin", "-y", "-i", src,
           "-vf", f"scale=-2:'min({VIDEO_MAX_HEIGHT},ih)'",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
           "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", dst]
    try:
        result = subprocess.run(cmd, capture_output=True, stdin=subprocess.DEVNULL,
                                timeout=VIDEO_TIMEOUT_SECONDS)
    except FileNotFoundError:
        raise ImportFailed("The server cannot convert videos (ffmpeg is missing).")
    except subprocess.TimeoutExpired:
        raise ImportFailed("This video took too long to convert.")
    if result.returncode != 0 or not os.path.exists(dst) or os.path.getsize(dst) == 0:
        raise ImportFailed("This video could not be read. It may be damaged or incomplete.")


def _thumbnail(src: str, dst: str) -> Optional[bytes]:
    for seek in ("1", "0"):
        try:
            subprocess.run(["ffmpeg", "-nostdin", "-y", "-ss", seek, "-i", src, "-frames:v", "1",
                            "-vf", "scale=640:-2", dst], capture_output=True,
                           stdin=subprocess.DEVNULL, timeout=60)
        except Exception:
            return None
        if os.path.exists(dst) and os.path.getsize(dst) > 0:
            with open(dst, "rb") as handle:
                return handle.read()
    return None


def _probe(path: str) -> tuple[Optional[int], Optional[int], Optional[float]]:
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0:s=,", path],
            capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=30).stdout.split()
        width = height = duration = None
        for line in out:
            parts = [p for p in line.split(",") if p]
            if len(parts) >= 2 and width is None:
                width, height = int(parts[0]), int(parts[1])
            elif len(parts) == 1:
                duration = float(parts[0])
        return width, height, duration
    except Exception:
        return None, None, None


def _sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for piece in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(piece)
    return digest.hexdigest()


def _build_asset(row: MediaImport, workdir: str) -> MediaAsset:
    """Make and store the web copy; return the (unsaved) asset."""
    import s3_service
    from media_library_service import build_search_text, build_thumbnail_key

    original = os.path.join(workdir, "original")
    _download_to(original, row.drive_file_id)
    meta = drive_client.get_client().get_file(row.drive_file_id)

    if row.kind == "image":
        from media_library_upload import ContentTypeMismatch, process_upload_bytes
        with open(original, "rb") as handle:
            data = handle.read()
        try:
            processed = process_upload_bytes(row.content_type, data)
        except ContentTypeMismatch:
            raise ImportFailed("This photo could not be read.")
        ext = ".jpg" if processed.content_type == "image/jpeg" else os.path.splitext(row.filename)[1][:10].lower()
        key = _object_key(row, ext or ".jpg")
        s3_service.upload_file(processed.content, key, content_type=processed.content_type)
        return MediaAsset(
            object_key=key, media_type="image", content_type=processed.content_type,
            size_bytes=len(processed.content), width=processed.width, height=processed.height,
            thumbnail_key=None, checksum_sha256=processed.checksum,
            original_content_type=row.content_type, original_size_bytes=row.size_bytes,
            filename=row.filename[:255],
            search_text=build_search_text(row.filename, None, row.caption, []),
            description=row.caption, drive_md5=meta.get("md5Checksum"))

    web = os.path.join(workdir, "web.mp4")
    _transcode(original, web)
    width, height, duration = _probe(web)
    key = _object_key(row, ".mp4")
    with open(web, "rb") as handle:
        s3_service.upload_file(handle.read(), key, content_type="video/mp4")
    thumb_key = None
    thumb = _thumbnail(web, os.path.join(workdir, "thumb.jpg"))
    if thumb:
        thumb_key = build_thumbnail_key(key)
        try:
            s3_service.upload_file(thumb, thumb_key, content_type="image/jpeg")
        except Exception as exc:
            logger.warning("Thumbnail upload failed for import %s: %s", row.id, exc)
            thumb_key = None
    return MediaAsset(
        object_key=key, media_type="video", content_type="video/mp4",
        size_bytes=os.path.getsize(web), width=width, height=height,
        duration_seconds=duration, thumbnail_key=thumb_key, checksum_sha256=_sha256(web),
        original_content_type=row.content_type, original_size_bytes=row.size_bytes,
        filename=row.filename[:255],
        search_text=build_search_text(row.filename, None, row.caption, []),
        description=row.caption, drive_md5=meta.get("md5Checksum"))


def _claim(db: Session, row_id: int) -> bool:
    """Take a pending row; False if another worker run took it first."""
    taken = (db.query(MediaImport)
             .filter(MediaImport.id == row_id, MediaImport.status == "pending")
             .update({"status": "processing", "attempts": MediaImport.attempts + 1,
                      "updated_at": datetime.utcnow()}, synchronize_session=False))
    db.commit()
    return taken == 1


def process_one(db: Session, row: MediaImport) -> bool:
    """Import one claimed row. Returns True when the asset now exists."""
    workdir = tempfile.mkdtemp(prefix="myzakat-import-")
    try:
        asset = _build_asset(row, workdir)
        asset.project_id = row.proposal_id
        asset.fundraising_project_id = None if row.proposal_id else row.fundraising_project_id
        asset.owner_id = row.owner_id
        asset.drive_file_id = row.drive_file_id
        # 'drive': found in a folder staff made in Drive (drive_filing.py), or
        # in a project's Drive folder by the sync (drive_media_sync.py).
        asset.source = {"portal": "portal", "drive_folder": "drive", "drive_sync": "drive"}.get(row.source, "site")
        asset.status = "submitted"
        if row.publish:
            # The admin who filed the folder chose "publish right away": that
            # choice is their review, recorded as such.
            asset.status = "public"
            asset.reviewed_by_id = row.owner_id
            asset.reviewed_at = datetime.utcnow()
        asset.tags = []
        db.add(asset)
        db.flush()
        row.asset_id = asset.id
        row.status = "done"
        row.error = None
        db.commit()
        logger.event(ev.DRIVE_MIRRORED, "a field photo or video is ready for review",
                     outcome=ev.OUTCOME_SUCCESS, import_id=row.id, asset_id=asset.id,
                     proposal_id=row.proposal_id, kind=row.kind, published=bool(row.publish))
        return True
    except Exception as exc:
        db.rollback()
        row = db.query(MediaImport).filter(MediaImport.id == row.id).first()
        reason = str(exc) if isinstance(exc, ImportFailed) else "The file could not be prepared. We will try again."
        row.error = reason
        row.status = "failed" if (isinstance(exc, ImportFailed) or row.attempts >= MAX_ATTEMPTS) else "pending"
        db.commit()
        logger.event(ev.DRIVE_SYNC_FAILED, "a field photo or video could not be imported",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, import_id=row.id, attempts=row.attempts)
        return False
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def process_pending(db: Session, limit: int = 5) -> int:
    """Import up to `limit` pending rows, oldest first. Returns how many landed."""
    if not drive_client.is_enabled():
        return 0
    stuck_before = datetime.utcnow() - STUCK_AFTER
    (db.query(MediaImport)
     .filter(MediaImport.status == "processing", MediaImport.updated_at < stuck_before)
     .update({"status": "pending"}, synchronize_session=False))
    db.commit()
    done = 0
    ids = [i for (i,) in db.query(MediaImport.id).filter(MediaImport.status == "pending")
           .order_by(MediaImport.id).limit(limit).all()]
    for row_id in ids:
        if not _claim(db, row_id):
            continue
        row = db.query(MediaImport).filter(MediaImport.id == row_id).first()
        if process_one(db, row):
            done += 1
    return done


def status_for_portal(row: MediaImport, asset: Optional[MediaAsset]) -> str:
    """One word the field team understands: where their file stands."""
    if row.status in ("pending", "processing"):
        return "processing"
    if row.status == "failed":
        return "failed"
    if asset is None:
        return "removed"
    return {"submitted": "in_review", "public": "published"}.get(asset.status, "not_published")
