"""Media library byte serving.

  GET /api/media-library/{id}/file      the asset itself (the web copy)
  GET /api/media-library/{id}/thumb     its thumbnail
  GET /api/media-library/{id}/original  the untouched upload, as a download
  GET /api/media-library/originals/zip  several originals in one ZIP

Kept apart from media_library.py because this is the path where a mistake leaks a
photo. The web copy and thumbnail follow one rule, read from the `status` column:

  public              -> anyone, cacheable
  private | submitted -> the owner, an admin or a manager; everyone else gets 404

Originals follow a stricter one, whatever the status: the owner, an admin or a
manager, and nobody else. A public asset's original is still private -- it is
the camera's file, GPS coordinates and all.
"""
from __future__ import annotations

import re
import zipfile
from datetime import datetime
from typing import Iterator, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from auth_utils import role_of, get_optional_user
from database import get_db
from logging_config import get_logger
from models import MediaAsset, User
from routers.static_files import stream_s3_object
from s3_service import download_file, file_exists, get_file_info, iter_file_chunks
from media_library_service import drive_original_id

logger = get_logger(__name__)
router = APIRouter()

PUBLIC_CACHE = 'public, max-age=86400'
PRIVATE_CACHE = 'private, no-store'


def _visible_asset(db: Session, asset_id: int, user: Optional[User]) -> MediaAsset:
    """The asset, if this caller may read its bytes. Otherwise 404.

    404 rather than 403 throughout: a 403 tells an unauthorised caller that the
    asset exists.
    """
    asset = db.query(MediaAsset).filter(MediaAsset.id == asset_id).first()
    if asset is None:
        raise HTTPException(status_code=404, detail="Media not found")

    if asset.status == "public":
        return asset
    if user is None:
        raise HTTPException(status_code=404, detail="Media not found")
    if role_of(user) in ("admin", "manager"):
        return asset
    if asset.owner_id == user.id:
        return asset
    raise HTTPException(status_code=404, detail="Media not found")


@router.get("/{asset_id}/file")
@router.head("/{asset_id}/file")
async def serve_media_file(
    asset_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    """Serve the asset bytes, subject to its status."""
    asset = _visible_asset(db, asset_id, user)

    if not file_exists(asset.object_key):
        logger.warning("Media row %s points at a missing object %s", asset.id, asset.object_key)
        raise HTTPException(status_code=404, detail="Media not found")

    return stream_s3_object(
        asset.object_key,
        request,
        content_type=asset.content_type,
        cache_control=PUBLIC_CACHE if asset.status == "public" else PRIVATE_CACHE,
    )


@router.get("/{asset_id}/thumb")
async def serve_media_thumbnail(
    asset_id: int,
    request: Request,
    w: int = 0,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    """Serve the thumbnail, falling back to the image itself when there is none."""
    from fastapi.responses import Response
    from image_cache import cache_get, cache_put, make_cache_key, resize_image

    asset = _visible_asset(db, asset_id, user)
    key = asset.thumbnail_key or (asset.object_key if asset.media_type == "image" else None)
    if key is None:
        raise HTTPException(status_code=404, detail="No thumbnail for this media")

    cache_control = PUBLIC_CACHE if asset.status == "public" else PRIVATE_CACHE

    if not w:
        return stream_s3_object(key, request, content_type="image/jpeg",
                                cache_control=cache_control)

    cache_key = make_cache_key(key, width=w, fmt="jpeg")
    cached = cache_get(cache_key)
    if cached is not None:
        data, content_type = cached
        return Response(content=data, media_type=content_type,
                        headers={'Cache-Control': cache_control})

    original = download_file(key)
    if original is None:
        raise HTTPException(status_code=404, detail="Thumbnail not found")

    data, content_type = resize_image(original, target_width=w, output_format="JPEG")
    cache_put(cache_key, data, content_type)
    return Response(content=data, media_type=content_type,
                    headers={'Cache-Control': cache_control})


# ── Originals ────────────────────────────────────────────────────────

# Extension for an asset's web copy when it stands in for a missing original
# in a ZIP. The web copy is always one of these after processing.
_WEB_COPY_EXTENSIONS = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
    "image/webp": ".webp", "video/mp4": ".mp4", "video/webm": ".webm",
    "video/quicktime": ".mov",
}

_UNSAFE_NAME_CHARS = re.compile(r'[\\/\x00-\x1f\x7f<>:"|?*]')


def _may_download_original(asset: MediaAsset, user: Optional[User]) -> bool:
    if user is None:
        return False
    return role_of(user) in ("admin", "manager") or asset.owner_id == user.id


def _safe_download_name(name: Optional[str], fallback: str) -> str:
    """The uploaded filename, made safe to put in a header or a ZIP entry.

    Path separators and control characters go (a ZIP entry named
    "../../x" would otherwise unpack outside the folder); everything else,
    Arabic included, is kept -- it is the name the agent's phone gave it.
    """
    cleaned = _UNSAFE_NAME_CHARS.sub("_", (name or "").strip()).strip(". ")
    return cleaned[:200] or fallback


def _attachment_header(filename: str) -> str:
    """Content-Disposition for a download, with a UTF-8 name for browsers
    that read filename* and an ASCII one for those that don't."""
    ascii_name = filename.encode("ascii", "replace").decode("ascii").replace("?", "_").replace('"', "_")
    return f'attachment; filename="{ascii_name}"; filename*=UTF-8\'\'{quote(filename, safe="")}'


@router.get("/{asset_id}/original")
async def download_original(
    asset_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    """The file exactly as it was uploaded, as a download.

    Streamed from storage in chunks: an original can be a multi-gigabyte
    video and must not be held in memory. Works from a plain link, because
    get_optional_user accepts the media_session cookie.
    """
    asset = db.query(MediaAsset).filter(MediaAsset.id == asset_id).first()
    if asset is None or not _may_download_original(asset, user):
        raise HTTPException(status_code=404, detail="Media not found")
    drive_id = drive_original_id(asset)
    if drive_id:
        # Sent from the field straight into Drive: Drive holds the original.
        import drive_client
        filename = _safe_download_name(asset.filename, f"media-{asset.id}")
        logger.info("Original of media %s downloaded from Drive by user %s", asset.id, user.id)
        return StreamingResponse(
            drive_client.get_client().iter_content(drive_id),
            media_type=asset.original_content_type or "application/octet-stream",
            headers={"Content-Disposition": _attachment_header(filename),
                     "Content-Length": str(asset.original_size_bytes),
                     "Cache-Control": PRIVATE_CACHE},
        )
    if not asset.original_key:
        raise HTTPException(
            status_code=404,
            detail="The original of this file was not kept: it was uploaded before originals were stored.",
        )

    info = get_file_info(asset.original_key)
    if info is None:
        logger.warning("Media row %s points at a missing original %s", asset.id, asset.original_key)
        raise HTTPException(status_code=404, detail="Original file not found")

    filename = _safe_download_name(asset.filename, f"media-{asset.id}")
    logger.info("Original of media %s downloaded by user %s", asset.id, user.id)
    return StreamingResponse(
        iter_file_chunks(asset.original_key),
        media_type=asset.original_content_type or info["content_type"],
        headers={
            "Content-Disposition": _attachment_header(filename),
            "Content-Length": str(info["size"]),
            "Cache-Control": PRIVATE_CACHE,
        },
    )


class _ZipSink:
    """A write-only stream ZipFile writes into, drained between chunks so the
    archive goes out as it is built. ZipFile copes with a stream that has no
    tell()/seek(): it tracks the position itself and writes data descriptors
    after each entry instead of seeking back to patch the header."""

    def __init__(self) -> None:
        self._parts: list = []

    def write(self, data: bytes) -> int:
        self._parts.append(bytes(data))
        return len(data)

    def flush(self) -> None:
        pass

    def drain(self) -> Iterator[bytes]:
        if self._parts:
            data = b"".join(self._parts)
            self._parts = []
            yield data


def _zip_entries(assets: list) -> list:
    """(entry name, object key, timestamp) per asset, names made unique.

    An asset with no original (uploaded before originals were kept) gets its
    web copy instead, marked "_web" so nobody mistakes it for the original.
    """
    entries = []
    seen = set()
    for asset in assets:
        name = _safe_download_name(asset.filename, f"media-{asset.id}")
        key = asset.original_key
        drive_id = drive_original_id(asset)
        if drive_id:
            key = ("drive", drive_id)
        elif not key:
            stem = name.rsplit(".", 1)[0] if "." in name else name
            name = f"{stem}_web{_WEB_COPY_EXTENSIONS.get(asset.content_type, '')}"
            key = asset.object_key
        unique, n = name, 2
        while unique.lower() in seen:
            stem, dot, ext = name.rpartition(".")
            unique = f"{stem} ({n}).{ext}" if dot else f"{name} ({n})"
            n += 1
        seen.add(unique.lower())
        entries.append((unique, key, asset.created_at or datetime.utcnow()))
    return entries


def _iter_zip(entries: list) -> Iterator[bytes]:
    """Build the ZIP on the fly: stored, not compressed (photos and videos
    don't compress, and recompressing would cost CPU for nothing), one entry
    at a time, never more than a chunk in memory."""
    sink = _ZipSink()
    missing = []
    with zipfile.ZipFile(sink, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
        for name, key, created_at in entries:
            if isinstance(key, tuple):
                import drive_client
                chunks = drive_client.get_client().iter_content(key[1])
            elif not file_exists(key):
                logger.warning("ZIP of originals: object %s is missing, skipped", key)
                missing.append(name)
                continue
            info = zipfile.ZipInfo(name, date_time=max(created_at, datetime(1980, 1, 1)).timetuple()[:6])
            info.compress_type = zipfile.ZIP_STORED
            if not isinstance(key, tuple):
                chunks = iter_file_chunks(key)
            with archive.open(info, "w", force_zip64=True) as entry:
                for chunk in chunks:
                    entry.write(chunk)
                    yield from sink.drain()
            yield from sink.drain()
        if missing:
            archive.writestr(
                "FICHIERS-MANQUANTS.txt",
                "Ces fichiers sont introuvables dans le stockage :\n" + "\n".join(missing) + "\n",
            )
    yield from sink.drain()


@router.get("/originals/zip")
async def download_originals_zip(
    ids: Optional[str] = Query(None, description="Comma-separated asset ids"),
    project_id: Optional[str] = Query(None, description="A project's folder; 'unassigned' for none"),
    owner_id: Optional[str] = Query(None, description="A workspace (admin/manager); 'unassigned' for none"),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    """Several originals in one ZIP: a selection, a project folder or a
    workspace. Field staff only ever get their own files, whatever they ask for.
    """
    if user is None or role_of(user) not in ("admin", "manager", "field_staff"):
        raise HTTPException(status_code=404, detail="Not found")
    if not (ids or project_id or owner_id):
        raise HTTPException(status_code=400, detail="Choose files, a project or a workspace.")

    query = db.query(MediaAsset)
    if role_of(user) not in ("admin", "manager"):
        query = query.filter(MediaAsset.owner_id == user.id)

    if ids:
        try:
            id_list = [int(part) for part in ids.split(",") if part.strip()]
        except ValueError:
            raise HTTPException(status_code=400, detail="ids must be a comma-separated list of integers")
        if not id_list or any(i <= 0 or i > 2**31 - 1 for i in id_list):
            raise HTTPException(status_code=400, detail="ids must be a comma-separated list of integers")
        query = query.filter(MediaAsset.id.in_(id_list))

    # A fundraising project's folder ("f3"); a proposal's is a plain id, below.
    if project_id and project_id[:1] in ("f", "F"):
        digits = project_id[1:]
        if not digits.isdigit() or not (0 < int(digits) <= 2**31 - 1):
            raise HTTPException(status_code=400, detail="project_id must be an integer or 'unassigned'")
        query = query.filter(MediaAsset.fundraising_project_id == int(digits))
        project_id = None
    elif project_id == "unassigned":
        query = query.filter(MediaAsset.project_id.is_(None), MediaAsset.fundraising_project_id.is_(None))
        project_id = None

    for column, raw, label in (
        (MediaAsset.project_id, project_id, "project_id"),
        (MediaAsset.owner_id, owner_id, "owner_id"),
    ):
        if not raw:
            continue
        if raw == "unassigned":
            query = query.filter(column.is_(None))
            continue
        try:
            value = int(raw)
        except ValueError:
            raise HTTPException(status_code=400, detail=f"{label} must be an integer or 'unassigned'")
        if value <= 0 or value > 2**31 - 1:
            raise HTTPException(status_code=400, detail=f"{label} must be an integer or 'unassigned'")
        query = query.filter(column == value)

    assets = query.order_by(MediaAsset.created_at.asc(), MediaAsset.id.asc()).all()
    if not assets:
        raise HTTPException(status_code=404, detail="No files to download.")

    filename = f"medias-originaux-{datetime.utcnow():%Y%m%d-%H%M}.zip"
    logger.info("ZIP of %s originals downloaded by user %s", len(assets), user.id)
    return StreamingResponse(
        _iter_zip(_zip_entries(assets)),
        media_type="application/zip",
        headers={
            "Content-Disposition": _attachment_header(filename),
            "Cache-Control": PRIVATE_CACHE,
        },
    )
