"""The website's media, stored in Google Drive.

Every image and video the public site shows lives in the organisation's Shared
Drive, under a "2. Website" folder (beside "1. Projects",
see drive_folders.py) with one subfolder per section:

    2. Website/
      Slideshow/  Stories/  Events/  Gallery/  Programs/  Program categories/
      Testimonials/  Media library/  Media library/Originals/
      Sponsorship photos/  Thumbnails/  Other/

The server keeps only what the application needs (database, private documents)
plus a disposable cache of Drive files (drive_cache.py). Nothing about the site
changes: an object keeps the key it always had (`images/slide_1.jpg`), content
rows keep the URL they always held, and s3_service asks this module whether a
key lives in Drive before falling back to MinIO. That fallback is what makes the
move incremental: anything not yet moved is still served from MinIO.

What stays on the server, never in Drive (APPLICATION_PREFIXES): sponsorship
case documents (identity papers, children's records), proofs of manual
donations, and report attachments uploaded before the Drive portal existed.
Sponsorship *photos* shown on the site go to Drive.

Switched on by SITE_MEDIA_STORAGE=drive (with Drive configured). Off, new
uploads go to MinIO as before; keys already moved are still read from Drive.
"""
from __future__ import annotations

import logging
import os
from datetime import datetime
from typing import Iterator, Optional

import drive_cache
import drive_client
import log_events as ev
from logging_config import get_logger

logger = get_logger(__name__)

# The top folder's key in drive_paths: every website path starts with it.
# Its name in Drive is WEBSITE_FOLDER_NAME; the folder was called "Website"
# until the worker renamed it in place (drive_folders.reorganise), and paths
# are keys, not names, so the rows recorded before still lead to it.
WEBSITE_FOLDER = "Website"
WEBSITE_FOLDER_NAME = "2. Website"
# Its name in layout 2 (before every project moved into one "1. Projects").
LEGACY_WEBSITE_FOLDER_NAME = "3. Website"

# Never in Drive: the application's own private files.
APPLICATION_PREFIXES = ("proposal-reports/", "manual_proofs/")

# What upload_file()'s metadata "type" says, mapped to a section folder.
SECTION_BY_TYPE = {
    "event_image": "Events",
    "gallery": "Gallery",
    "category_video": "Program categories",
    "program_video": "Programs",
    "slideshow_image": "Slideshow",
    "story_video": "Stories",
    "story_image": "Stories",
    "testimonial_image": "Testimonials",
    "testimonial_video": "Testimonials",
    "video_thumbnail": "Thumbnails",
}

# Tests point this at their own session factory.
session_factory = None


def _session():
    if session_factory is not None:
        return session_factory()
    from database import SessionLocal
    return SessionLocal()


def writes_enabled() -> bool:
    """New website media goes to Drive."""
    return (os.getenv("SITE_MEDIA_STORAGE", "").strip().lower() == "drive"
            and drive_client.is_enabled())


def reads_enabled() -> bool:
    """Keys may be looked up in Drive (anything moved stays readable)."""
    return drive_client.is_enabled()


def is_site_key(object_key: str) -> bool:
    """True for website media, False for the application's private files."""
    key = (object_key or "").lstrip("/")
    if not key or key.startswith(APPLICATION_PREFIXES):
        return False
    if key.startswith("sponsorship/"):
        return "/public/" in key        # case photos shown on the site
    return True


def section_for(object_key: str, metadata: Optional[dict] = None) -> str:
    key = object_key.lstrip("/")
    if key.startswith("originals/"):
        return "Media library/Originals"
    if key.startswith("workspaces/"):
        return "Thumbnails" if key.endswith("_thumb.jpg") else "Media library"
    if key.startswith("sponsorship/"):
        return "Sponsorship photos"
    kind = str((metadata or {}).get("type") or "").strip()
    if kind in SECTION_BY_TYPE:
        return SECTION_BY_TYPE[kind]
    if key.endswith("_thumb.jpg"):
        return "Thumbnails"
    if kind:
        # The admin's generic upload passes its own type (logo, hero, …).
        return kind.replace("_", " ").strip().capitalize()[:60] or "Other"
    return "Other"


# ── Folders ───────────────────────────────────────────────────────────

def folder_for(db, section: str) -> str:
    """The id of 2. Website/<section>, creating any missing level once.

    Levels are found by path in drive_paths, never by name in Drive, so the
    top folder can be renamed or moved without losing the tree under it.
    """
    from drive_folders import layout_signature
    from models import DrivePath

    parent = drive_client.root_folder_id()
    path = ""
    for part in [WEBSITE_FOLDER] + [p for p in section.split("/") if p]:
        path = f"{path}/{part}" if path else part
        row = db.query(DrivePath).filter(DrivePath.path == path).first()
        if row is None:
            top = path == WEBSITE_FOLDER
            name = WEBSITE_FOLDER_NAME if top else part
            folder = drive_client.get_client().create_folder(
                name, parent, app_properties={"myzakat": "1", "role": "website", "path": path})
            row = DrivePath(path=path, folder_id=folder["id"],
                            name_applied=layout_signature(parent, name) if top else None)
            db.add(row)
            db.commit()
            logger.event(ev.DRIVE_FOLDER_CREATED, "a website folder was created in Drive",
                         folder="website", path=path)
        parent = row.folder_id
    return parent


# ── Objects ───────────────────────────────────────────────────────────

def lookup(object_key: str):
    """The DriveObject for a key, or None (not in Drive)."""
    if not reads_enabled() or not object_key:
        return None
    from models import DriveObject

    db = _session()
    try:
        row = db.query(DriveObject).filter(DriveObject.object_key == object_key.lstrip("/")).first()
        if row is not None:
            db.expunge(row)
        return row
    finally:
        db.close()


def put(object_key: str, data: bytes, content_type: Optional[str],
        metadata: Optional[dict] = None, section: Optional[str] = None):
    """Store bytes in Drive under the key; replaces an earlier file for it."""
    from models import DriveObject

    key = object_key.lstrip("/")
    section = section or section_for(key, metadata)
    db = _session()
    try:
        folder_id = folder_for(db, section)
        name = key.rsplit("/", 1)[-1]
        file = drive_client.get_client().upload_bytes(
            name=name, parent_id=folder_id,
            content_type=content_type or "application/octet-stream", data=data,
            app_properties={"myzakat": "1", "kind": "website", "object_key": key[:120]})
        row = db.query(DriveObject).filter(DriveObject.object_key == key).first()
        replaced = None
        if row is None:
            row = DriveObject(object_key=key)
            db.add(row)
        else:
            replaced = (row.drive_file_id, row.md5)
        row.drive_file_id = file["id"]
        row.size_bytes = int(file.get("size") or len(data))
        row.content_type = content_type
        row.md5 = file.get("md5Checksum")
        row.section = section
        row.created_at = datetime.utcnow()
        db.commit()
        db.refresh(row)
        db.expunge(row)
    finally:
        db.close()
    if replaced:
        drive_cache.forget(*replaced)
        _trash(replaced[0], key)
    logger.event(ev.DRIVE_MIRRORED, "a website file was stored in Drive",
                 outcome=ev.OUTCOME_SUCCESS, section=section, size_bytes=len(data))
    return row


def _fetch(row):
    return lambda: drive_client.get_client().iter_content(row.drive_file_id)


def cached_path(row) -> str:
    return drive_cache.get_path(row.drive_file_id, row.md5, _fetch(row))


def read(row) -> bytes:
    return drive_cache.read_all(cached_path(row))


def read_range(row, start: int, end: int) -> bytes:
    return drive_cache.read_range(cached_path(row), start, end)


def iter_chunks(row, chunk_size: int = 1024 * 1024) -> Iterator[bytes]:
    return drive_cache.iter_file(cached_path(row), chunk_size)


def info(row) -> dict:
    return {
        "size": row.size_bytes,
        "content_type": row.content_type or "application/octet-stream",
        "last_modified": row.created_at,
        "etag": row.md5 or row.drive_file_id,
    }


def _trash(file_id: str, key: str) -> None:
    try:
        drive_client.get_client().trash(file_id)
    except Exception as exc:
        logger.event(ev.DRIVE_SYNC_FAILED, "could not move a website file to the Drive trash",
                     level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, object_key=key)


def delete(object_key: str) -> bool:
    """Forget the key and put its Drive file in the Drive trash (30-day undo)."""
    from models import DriveObject

    key = object_key.lstrip("/")
    db = _session()
    try:
        row = db.query(DriveObject).filter(DriveObject.object_key == key).first()
        if row is None:
            return False
        file_id, md5 = row.drive_file_id, row.md5
        db.delete(row)
        db.commit()
    finally:
        db.close()
    drive_cache.forget(file_id, md5)
    _trash(file_id, key)
    return True


def list_keys(prefix: str = "") -> list:
    """Every key in Drive under `prefix`, for listings that merge with MinIO's."""
    if not reads_enabled():
        return []
    from models import DriveObject

    db = _session()
    try:
        query = db.query(DriveObject)
        if prefix:
            query = query.filter(DriveObject.object_key.like(prefix.replace("%", r"\%") + "%"))
        rows = query.all()
        for row in rows:
            db.expunge(row)
        return rows
    finally:
        db.close()
