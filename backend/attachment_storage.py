"""Where a report attachment's bytes live, and how to stream them.

An attachment is either in MinIO (`object_key`, everything uploaded through the
multipart portal endpoints) or in Google Drive (`drive_file_id`, everything
uploaded through the resumable path). The portal and the admin both download
through attachment_response(), so neither has to know which.
"""
from __future__ import annotations

import io as _io

from fastapi import HTTPException
from fastapi.responses import StreamingResponse

import drive_client
import s3_service
from http_headers import content_disposition
from models import ProposalReportAttachment


def attachment_response(attachment: ProposalReportAttachment, *, on_missing=None):
    """Stream an attachment from wherever its bytes live: Drive or MinIO.

    From Drive it is streamed piece by piece, so a multi-gigabyte video is
    never held in memory. `on_missing` is called before the 404, for callers
    that log a recorded-but-missing file.
    """
    headers = {"Content-Disposition": content_disposition(attachment.filename)}
    if attachment.drive_file_id:
        try:
            client = drive_client.get_client()
            meta = client.get_file(attachment.drive_file_id)
        except drive_client.DriveError:
            if on_missing:
                on_missing()
            raise HTTPException(status_code=404, detail="The stored file could not be read")
        if meta.get("size"):
            headers["Content-Length"] = str(meta["size"])
        return StreamingResponse(client.iter_content(attachment.drive_file_id),
                                 media_type=attachment.content_type, headers=headers)

    content = s3_service.download_file(attachment.object_key) if attachment.object_key else None
    if content is None:
        if on_missing:
            on_missing()
        raise HTTPException(status_code=404, detail="The stored file could not be read")
    return StreamingResponse(
        _io.BytesIO(content),
        media_type=attachment.content_type,
        headers=headers,
    )

