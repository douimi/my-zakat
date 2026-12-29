"""Drive folders to file: folders staff made by hand in the Drive's root.

Admin only. See drive_filing.py.

  GET  /api/drive-folders/unfiled                         the folders, the projects they can go under,
                                                           and the latest filings
  GET  /api/drive-folders/unfiled/thumbnails/{file_id}    a preview the list showed (signed-in admin;
                                                           header or media-session cookie, for <img>)
  POST /api/drive-folders/unfiled/{folder_id}/file        file one: {"attach_to": "P7" (project number),
                                                           "merge": bool} or {"create": {...}},
                                                           plus "publish": bool
  GET  /api/drive-folders/media-sync                      what syncing the site with the projects' Drive
                                                           folders would change (drive_media_sync.py)
  POST /api/drive-folders/media-sync/apply                do it now: {"force_hides": bool}
"""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import drive_client
import drive_filing
from auth_utils import get_current_admin, get_optional_user
from database import get_db
from logging_config import get_logger
from models import User

logger = get_logger(__name__)
router = APIRouter()

DRIVE_DOWN = "Google Drive could not be reached. Try again in a minute."


class CreateProject(BaseModel):
    title: str = Field(default="", max_length=300)
    short_description: str = Field(default="", max_length=5000)
    location: Optional[str] = Field(default=None, max_length=300)
    completed_on: Optional[date] = None
    spent_usd: Optional[float] = None


class FileRequest(BaseModel):
    attach_to: Optional[str] = Field(default=None, max_length=20)
    # Attach to a record that already has a folder: move this one into its
    # "Photos & videos" instead (offered by the 409 that refuses the attach).
    merge: bool = False
    create: Optional[CreateProject] = None
    # Publish the photos and videos at once instead of the review queue.
    publish: bool = False


def _problem(exc: drive_filing.FilingProblem) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"detail": exc.message, **exc.extra})


@router.get("/unfiled")
def list_unfiled(
    refresh: bool = False,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    try:
        return drive_filing.list_unfiled(db, refresh=refresh)
    except drive_client.DriveError as exc:
        logger.warning("Listing the Drive's loose folders failed: %s", exc)
        raise HTTPException(status_code=502, detail=DRIVE_DOWN)


@router.get("/unfiled/thumbnails/{file_id}")
def thumbnail(
    file_id: str,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user),
):
    if user is None or not user.is_admin:
        raise HTTPException(status_code=404, detail="Not found")
    if not drive_client.is_enabled():
        raise HTTPException(status_code=404, detail="Not found")
    data = drive_filing.thumbnail(file_id)
    if data is None:
        raise HTTPException(status_code=404, detail="No preview")
    kind = "image/png" if data[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
    return Response(content=data, media_type=kind,
                    headers={"Cache-Control": "private, max-age=600"})


@router.post("/unfiled/{folder_id}/file")
def file_folder(
    folder_id: str,
    payload: FileRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    try:
        filing, outcome = drive_filing.file_folder(
            db, folder_id, admin=current_admin, attach_to=payload.attach_to, merge=payload.merge,
            create=payload.create.model_dump() if payload.create else None,
            publish=payload.publish)
    except drive_filing.FilingProblem as exc:
        return _problem(exc)
    except drive_client.DriveError as exc:
        logger.warning("Filing Drive folder %s failed: %s", folder_id, exc)
        raise HTTPException(status_code=502, detail=DRIVE_DOWN)
    # Queue the imports now rather than at the next worker pass.
    background_tasks.add_task(drive_filing.scan_after_filing, filing.id)
    return {"filing_id": filing.id, **outcome}


# ── Drive → site media sync (drive_media_sync.py) ────────────────────────

class MediaSyncRequest(BaseModel):
    # Apply hides the safety limit held back (an admin checked the Drive).
    force_hides: bool = False


SYNC_LIST_LIMIT = 200


def _public_plan(plan) -> dict:
    """The plan for the admin: counts, and each list without internal refs."""
    def clean(items):
        return [{k: v for k, v in item.items() if k not in ("to_ref", "file_id")} for item in items[:SYNC_LIST_LIMIT]]
    return {**plan.summary(), "lists": {
        "imports": clean(plan.imports), "moves": clean(plan.moves),
        "hides": clean(plan.hides), "restores": clean(plan.restores),
    }}


@router.get("/media-sync")
def media_sync_preview(db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    """What a sync would change, without changing anything."""
    import drive_media_sync
    if not drive_client.is_enabled():
        raise HTTPException(status_code=503, detail="Google Drive is not configured on this server.")
    try:
        plan = drive_media_sync.build_plan(db)
    except Exception as exc:
        logger.warning("Media sync preview failed: %s", exc)
        raise HTTPException(status_code=502, detail=DRIVE_DOWN)
    return {**_public_plan(plan), "worker_enabled": drive_media_sync.is_enabled()}


@router.post("/media-sync/apply")
def media_sync_apply(body: MediaSyncRequest, db: Session = Depends(get_db),
                     admin: User = Depends(get_current_admin)):
    """Sync now. New files go to the review queue; nothing is ever deleted."""
    import drive_media_sync
    if not drive_client.is_enabled():
        raise HTTPException(status_code=503, detail="Google Drive is not configured on this server.")
    try:
        plan = drive_media_sync.build_plan(db)
    except Exception as exc:
        logger.warning("Media sync failed: %s", exc)
        raise HTTPException(status_code=502, detail=DRIVE_DOWN)
    counts = drive_media_sync.apply_plan(db, plan, force_hides=body.force_hides, trigger="admin")
    return {"applied": counts, **_public_plan(plan)}
