"""Google Drive, reached as the organisation's service account.

A thin client over the Drive v3 REST API: only the calls the site makes, each
with `supportsAllDrives=true` because everything lives in one Shared Drive.
Nothing here knows about projects, reports or the database; drive_folders.py
and drive_uploads.py build on it.

Off unless configured. With no service account or no Shared Drive id,
is_enabled() is False and every Drive feature in the site stands aside, so a
deployment without the Google setup behaves exactly as it did before Drive.

Configuration (backend and worker):
  GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON  the key file's JSON, raw or base64
  GOOGLE_DRIVE_SHARED_DRIVE_ID       the Shared Drive the site writes to
  GOOGLE_DRIVE_ROOT_FOLDER_ID        optional; the folder project folders go
                                     in, defaulting to the Shared Drive's root
  GOOGLE_DRIVE_IMPERSONATE           optional; a Workspace user the service
                                     account acts as (domain-wide delegation).
                                     Lets the Shared Drive stay closed to
                                     everyone outside the organisation, which
                                     a bare service account is not part of.

Tests never reach Google: they install a fake with set_client_for_tests().
"""
from __future__ import annotations

import base64
import json
import os
import re
import threading
from dataclasses import dataclass
from typing import Any, Iterator, Optional

from logging_config import get_logger

logger = get_logger(__name__)

API = "https://www.googleapis.com/drive/v3"
UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files"
SCOPES = ["https://www.googleapis.com/auth/drive"]
FOLDER_MIME = "application/vnd.google-apps.folder"

# Every non-final chunk of a resumable upload must be a multiple of this.
CHUNK_GRANULE = 256 * 1024

# Fields asked for on every file we create or read, so callers get the size
# and checksum Drive computed rather than trusting what was sent.
FILE_FIELDS = "id,name,mimeType,size,md5Checksum,parents,trashed,appProperties"
# Listing a folder for staff (drive_filing.py): also when, a link to open it in
# Drive, and Drive's own preview of photos and videos.
LIST_FIELDS = FILE_FIELDS + ",createdTime,modifiedTime,webViewLink,thumbnailLink"
THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024

# (connect, read) seconds. A chunk of a few MiB to Google from the VPS takes
# well under a second; the read timeout is generous for Drive's slow moments.
TIMEOUT = (10, 120)


class DriveError(Exception):
    """Drive refused or failed a call. `status` is the HTTP status, if any."""

    def __init__(self, message: str, status: Optional[int] = None):
        super().__init__(message)
        self.status = status


class DriveNotConfigured(DriveError):
    """Drive is not set up on this deployment."""


class DriveSessionGone(DriveError):
    """A resumable upload session expired or was cancelled; start a new one."""


@dataclass
class ChunkResult:
    """Where a resumable upload stands after a chunk or a status query."""
    received: int                      # bytes Drive holds, contiguous from 0
    complete: bool = False
    file: Optional[dict] = None        # the created file, once complete


# ── Configuration ─────────────────────────────────────────────────────

def _env(name: str) -> str:
    return (os.getenv(name) or "").strip()


def shared_drive_id() -> str:
    return _env("GOOGLE_DRIVE_SHARED_DRIVE_ID")


def root_folder_id() -> str:
    return _env("GOOGLE_DRIVE_ROOT_FOLDER_ID") or shared_drive_id()


def _service_account_info() -> Optional[dict]:
    raw = _env("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON")
    if not raw:
        return None
    if not raw.startswith("{"):
        try:
            raw = base64.b64decode(raw).decode("utf-8")
        except Exception:
            logger.error("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON is neither JSON nor base64 JSON")
            return None
    try:
        return json.loads(raw)
    except ValueError:
        logger.error("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON is not valid JSON")
        return None


_client = None
_client_lock = threading.Lock()
_test_override = False


def is_enabled() -> bool:
    """True when the site should use Drive at all."""
    if _test_override:
        return _client is not None
    return bool(shared_drive_id() and _env("GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON"))


def get_client() -> "DriveClient":
    """The process-wide client, built on first use."""
    global _client
    if _test_override:
        if _client is None:
            raise DriveNotConfigured("Google Drive is not configured.")
        return _client
    if not is_enabled():
        raise DriveNotConfigured("Google Drive is not configured.")
    with _client_lock:
        if _client is None:
            info = _service_account_info()
            if info is None:
                raise DriveNotConfigured("The Drive service account key could not be read.")
            _client = DriveClient.from_service_account(
                info, subject=_env("GOOGLE_DRIVE_IMPERSONATE") or None)
        return _client


def set_client_for_tests(client) -> None:
    """Install a fake client, or None for "Drive off". Undo with reset_for_tests()."""
    global _client, _test_override
    _test_override = True
    _client = client


def reset_for_tests() -> None:
    global _client, _test_override
    _test_override = False
    _client = None


# ── The client ────────────────────────────────────────────────────────

def _check(response, what: str) -> None:
    if response.status_code >= 400:
        detail = ""
        try:
            detail = response.json().get("error", {}).get("message", "")
        except Exception:
            detail = (response.text or "")[:300]
        raise DriveError(f"{what} failed ({response.status_code}): {detail}",
                         status=response.status_code)


def _received_from_range(range_header: Optional[str]) -> int:
    """Bytes held, from a 308's `Range: bytes=0-N` (absent = nothing yet)."""
    if not range_header:
        return 0
    try:
        return int(range_header.split("-")[-1]) + 1
    except ValueError:
        return 0


class DriveClient:
    """Drive v3 over an authorised requests session."""

    def __init__(self, session):
        self.session = session

    @classmethod
    def from_service_account(cls, info: dict, subject: Optional[str] = None) -> "DriveClient":
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account

        credentials = service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
        if subject:
            credentials = credentials.with_subject(subject)
        return cls(AuthorizedSession(credentials))

    # Folders and files ────────────────────────────────────────────────

    def create_folder(self, name: str, parent_id: str,
                      app_properties: Optional[dict] = None) -> dict:
        body: dict[str, Any] = {"name": name, "mimeType": FOLDER_MIME, "parents": [parent_id]}
        if app_properties:
            body["appProperties"] = app_properties
        response = self.session.post(
            f"{API}/files", params={"supportsAllDrives": "true", "fields": FILE_FIELDS},
            json=body, timeout=TIMEOUT)
        _check(response, "Creating a Drive folder")
        return response.json()

    def get_file(self, file_id: str) -> dict:
        response = self.session.get(
            f"{API}/files/{file_id}",
            params={"supportsAllDrives": "true", "fields": FILE_FIELDS}, timeout=TIMEOUT)
        _check(response, "Reading Drive file metadata")
        return response.json()

    def update_file(self, file_id: str, *, name: Optional[str] = None,
                    add_parent: Optional[str] = None, remove_parents: Optional[list] = None,
                    trashed: Optional[bool] = None) -> dict:
        params = {"supportsAllDrives": "true", "fields": FILE_FIELDS}
        if add_parent:
            params["addParents"] = add_parent
        if remove_parents:
            params["removeParents"] = ",".join(remove_parents)
        body: dict[str, Any] = {}
        if name is not None:
            body["name"] = name
        if trashed is not None:
            body["trashed"] = trashed
        response = self.session.patch(f"{API}/files/{file_id}", params=params,
                                      json=body, timeout=TIMEOUT)
        _check(response, "Updating a Drive file")
        return response.json()

    def rename(self, file_id: str, name: str) -> dict:
        return self.update_file(file_id, name=name)

    def move(self, file_id: str, new_parent_id: str, *, name: Optional[str] = None) -> dict:
        """Into `new_parent_id`, renamed too when `name` is given, in one update.

        A Shared Drive item has exactly one parent, so the current one is read
        first and removed in the same call (Drive refuses a second parent).
        """
        current = self.get_file(file_id).get("parents") or []
        if current == [new_parent_id]:
            return self.update_file(file_id, name=name) if name is not None else self.get_file(file_id)
        return self.update_file(file_id, name=name, add_parent=new_parent_id,
                                remove_parents=[p for p in current if p != new_parent_id])

    def find_folder(self, name: str, parent_id: str) -> Optional[dict]:
        """A folder named `name` directly in `parent_id`, not trashed, or None."""
        escaped = name.replace("\\", "\\\\").replace("'", "\\'")
        parent = parent_id.replace("\\", "\\\\").replace("'", "\\'")
        params = {
            "q": (f"name = '{escaped}' and '{parent}' in parents "
                  f"and mimeType = '{FOLDER_MIME}' and trashed = false"),
            "supportsAllDrives": "true", "includeItemsFromAllDrives": "true",
            "fields": f"files({FILE_FIELDS})", "pageSize": "10",
        }
        if shared_drive_id():
            params.update({"corpora": "drive", "driveId": shared_drive_id()})
        response = self.session.get(f"{API}/files", params=params, timeout=TIMEOUT)
        _check(response, "Looking up a Drive folder")
        files = response.json().get("files") or []
        return files[0] if files else None

    def trash(self, file_id: str) -> dict:
        """Into the Drive trash: recoverable for 30 days, unlike a delete."""
        return self.update_file(file_id, trashed=True)

    def list_folder(self, folder_id: str, *, folders_only: bool = False,
                    limit: int = 1000) -> list[dict]:
        """What is directly in `folder_id`, not trashed: at most `limit` items.

        Each item has LIST_FIELDS (dates, a link staff can open, and a
        thumbnail link Drive may give for photos and videos). Pages through
        Drive's answer, 1000 at a time, until `limit`.
        """
        parent = folder_id.replace("\\", "\\\\").replace("'", "\\'")
        q = f"'{parent}' in parents and trashed = false"
        if folders_only:
            q += f" and mimeType = '{FOLDER_MIME}'"
        params = {
            "q": q, "supportsAllDrives": "true", "includeItemsFromAllDrives": "true",
            "fields": f"nextPageToken,files({LIST_FIELDS})",
            "pageSize": str(max(1, min(1000, limit))), "orderBy": "folder,name",
        }
        if shared_drive_id():
            params.update({"corpora": "drive", "driveId": shared_drive_id()})
        items: list[dict] = []
        while True:
            response = self.session.get(f"{API}/files", params=params, timeout=TIMEOUT)
            _check(response, "Listing a Drive folder")
            body = response.json()
            items.extend(body.get("files") or [])
            token = body.get("nextPageToken")
            if not token or len(items) >= limit:
                return items[:limit]
            params["pageToken"] = token

    def thumbnail_bytes(self, file_id: str, size: int = 320) -> Optional[bytes]:
        """The small preview Drive made of a photo or video, or None.

        Fetched with the service account's session and handed to the admin
        through our API: a thumbnail link only works for someone signed in to
        Drive, and the public site never links to Drive at all.
        """
        from urllib.parse import urlparse

        response = self.session.get(
            f"{API}/files/{file_id}",
            params={"supportsAllDrives": "true", "fields": "id,thumbnailLink"}, timeout=TIMEOUT)
        _check(response, "Reading a Drive thumbnail link")
        link = response.json().get("thumbnailLink")
        if not link:
            return None
        host = (urlparse(link).hostname or "").lower()
        if not (host.endswith(".googleusercontent.com") or host.endswith(".google.com")):
            return None     # only ever fetch from Google
        link = re.sub(r"=s\d+$", f"=s{int(size)}", link)
        response = self.session.get(link, timeout=TIMEOUT)
        if (response.status_code != 200
                or not (response.headers.get("Content-Type") or "").startswith("image/")
                or len(response.content) > THUMBNAIL_MAX_BYTES):
            return None
        return response.content

    # Resumable uploads ────────────────────────────────────────────────

    def start_resumable_upload(self, *, name: str, parent_id: str, content_type: str,
                               size: int, app_properties: Optional[dict] = None) -> str:
        """Open a resumable session and return its URI.

        The URI alone is enough to write to this one file, so it never leaves
        the server. Drive keeps a session for a week.
        """
        metadata: dict[str, Any] = {"name": name, "parents": [parent_id]}
        if app_properties:
            metadata["appProperties"] = {k: str(v) for k, v in app_properties.items()}
        response = self.session.post(
            UPLOAD_API,
            params={"uploadType": "resumable", "supportsAllDrives": "true",
                    "fields": FILE_FIELDS},
            headers={"X-Upload-Content-Type": content_type or "application/octet-stream",
                     "X-Upload-Content-Length": str(size)},
            json=metadata, timeout=TIMEOUT)
        _check(response, "Opening a Drive upload")
        location = response.headers.get("Location")
        if not location:
            raise DriveError("Drive opened an upload without a session URI")
        return location

    def _session_response(self, response, what: str) -> ChunkResult:
        if response.status_code == 308:
            return ChunkResult(received=_received_from_range(response.headers.get("Range")))
        if response.status_code in (200, 201):
            file = response.json()
            return ChunkResult(received=int(file.get("size") or 0), complete=True, file=file)
        if response.status_code in (404, 410):
            raise DriveSessionGone(f"{what}: the upload session is gone",
                                   status=response.status_code)
        _check(response, what)
        raise DriveError(f"{what}: unexpected status {response.status_code}",
                         status=response.status_code)

    def upload_chunk(self, session_uri: str, data: bytes, start: int, total: int) -> ChunkResult:
        end = start + len(data) - 1
        response = self.session.put(
            session_uri, data=data,
            headers={"Content-Range": f"bytes {start}-{end}/{total}",
                     "Content-Length": str(len(data))},
            # 308 here means "Resume Incomplete", not a redirect.
            timeout=TIMEOUT, allow_redirects=False)
        return self._session_response(response, "Sending a chunk to Drive")

    def upload_status(self, session_uri: str, total: int) -> ChunkResult:
        response = self.session.put(
            session_uri, data=b"",
            headers={"Content-Range": f"bytes */{total}", "Content-Length": "0"},
            timeout=TIMEOUT, allow_redirects=False)
        return self._session_response(response, "Asking Drive where an upload stands")

    def upload_bytes(self, *, name: str, parent_id: str, content_type: str, data: bytes,
                     app_properties: Optional[dict] = None,
                     chunk_bytes: int = 8 * 1024 * 1024) -> dict:
        """Upload a whole file the server already holds; returns the file."""
        total = len(data)
        if total == 0:
            raise DriveError("Refusing to upload an empty file to Drive")
        uri = self.start_resumable_upload(name=name, parent_id=parent_id,
                                          content_type=content_type, size=total,
                                          app_properties=app_properties)
        offset = 0
        while True:
            result = self.upload_chunk(uri, data[offset:offset + chunk_bytes], offset, total)
            if result.complete:
                return result.file
            offset = result.received

    # Reading bytes ────────────────────────────────────────────────────

    def iter_content(self, file_id: str, chunk_bytes: int = 1024 * 1024) -> Iterator[bytes]:
        response = self.session.get(
            f"{API}/files/{file_id}", params={"alt": "media", "supportsAllDrives": "true"},
            stream=True, timeout=TIMEOUT)
        _check(response, "Downloading from Drive")
        try:
            for piece in response.iter_content(chunk_size=chunk_bytes):
                if piece:
                    yield piece
        finally:
            response.close()

    def download(self, file_id: str) -> bytes:
        return b"".join(self.iter_content(file_id))

    # Changes (phase 2) ────────────────────────────────────────────────

    def start_page_token(self) -> str:
        response = self.session.get(
            f"{API}/changes/startPageToken",
            params={"supportsAllDrives": "true", "driveId": shared_drive_id()},
            timeout=TIMEOUT)
        _check(response, "Reading the Drive changes token")
        return response.json()["startPageToken"]

    def list_changes(self, page_token: str) -> dict:
        response = self.session.get(
            f"{API}/changes",
            params={"pageToken": page_token, "supportsAllDrives": "true",
                    "includeItemsFromAllDrives": "true", "driveId": shared_drive_id(),
                    "pageSize": "200",
                    "fields": f"nextPageToken,newStartPageToken,"
                              f"changes(fileId,removed,file({FILE_FIELDS}))"},
            timeout=TIMEOUT)
        _check(response, "Listing Drive changes")
        return response.json()
