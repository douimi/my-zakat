"""Resumable upload endpoints authenticated by the upload's own secret.

  GET  /api/drive-uploads/mode       which uploader the portal should use
  GET  /api/drive-uploads/{id}       where to resume          (X-Upload-Secret)
  PUT  /api/drive-uploads/{id}       one chunk, Content-Range (X-Upload-Secret)

Uploads are created from the portal, which requires a sign-in:
POST /api/project-proposals/portal/{proposal_id}/report/uploads (proposal_portal.py).
Everything after that needs only the secret returned then, because a portal
sign-in lasts 30 minutes and a large file on a weak link takes hours. See
drive_uploads.py for the protocol and the reasons behind it.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Header, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

import drive_uploads
from database import get_db

router = APIRouter()


def problem_response(exc: drive_uploads.UploadProblem) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code,
                        content=jsonable_encoder({"detail": str(exc), **exc.extra}))


async def read_capped(request: Request, cap: int) -> bytes:
    """The request body, refused as soon as it is larger than `cap`."""
    declared = request.headers.get("content-length")
    if declared is not None:
        try:
            if int(declared) > cap:
                raise drive_uploads.UploadProblem("Chunks may be at most %d bytes." % cap)
        except ValueError:
            raise drive_uploads.UploadProblem("Content-Length is not a number.")
    body = bytearray()
    async for piece in request.stream():
        body.extend(piece)
        if len(body) > cap:
            raise drive_uploads.UploadProblem("Chunks may be at most %d bytes." % cap)
    return bytes(body)


@router.get("/mode")
async def upload_mode():
    """`drive` when resumable uploads into Drive are available, else `legacy`."""
    return drive_uploads.mode()


@router.get("/{upload_id}")
async def upload_status(
    upload_id: str,
    x_upload_secret: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    try:
        upload = drive_uploads.authenticate(db, upload_id, x_upload_secret)
        return jsonable_encoder(drive_uploads.status(db, upload))
    except drive_uploads.UploadProblem as exc:
        return problem_response(exc)


@router.put("/{upload_id}")
async def upload_chunk(
    upload_id: str,
    request: Request,
    content_range: Optional[str] = Header(None),
    x_upload_secret: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    try:
        upload = drive_uploads.authenticate(db, upload_id, x_upload_secret)
        start, end, total = drive_uploads.parse_content_range(content_range)
        data = await read_capped(request, drive_uploads.MAX_CHUNK_BYTES)
        return jsonable_encoder(drive_uploads.receive_chunk(
            db, upload, start=start, end=end, total=total, data=data))
    except drive_uploads.UploadProblem as exc:
        return problem_response(exc)
