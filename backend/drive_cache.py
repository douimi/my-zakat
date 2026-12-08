"""A bounded, disposable disk cache of Drive files the website serves.

Drive is the only place the website's media is stored. But a page view cannot
go to Google for every image: it would be slow, and Drive throttles files that
are read too often. So each file is fetched from Drive once and kept here,
then served from disk, ranges included (video seeking), until it is evicted.

This is a cache, not storage: deleting the directory loses nothing, the next
request fetches again. Files are named after the Drive file id and its md5, so
a replaced file never serves stale bytes. Least recently used files are evicted
once the total passes DRIVE_CACHE_MAX_MB.

  DRIVE_CACHE_DIR      default /app/cache/drive (a docker volume in production)
  DRIVE_CACHE_MAX_MB   default 5120
"""
from __future__ import annotations

import hashlib
import os
import tempfile
import threading
from typing import Callable, Iterable, Iterator, Optional

from logging_config import get_logger

logger = get_logger(__name__)

_lock = threading.Lock()
_fetching: dict[str, threading.Lock] = {}


def cache_dir() -> str:
    path = os.getenv("DRIVE_CACHE_DIR") or os.path.join(tempfile.gettempdir(), "myzakat-drive-cache")
    os.makedirs(path, exist_ok=True)
    return path


def max_bytes() -> int:
    try:
        return int(os.getenv("DRIVE_CACHE_MAX_MB", "5120")) * 1024 * 1024
    except ValueError:
        return 5120 * 1024 * 1024


def _name(file_id: str, md5: Optional[str]) -> str:
    return hashlib.sha256(f"{file_id}:{md5 or ''}".encode()).hexdigest()


def path_for(file_id: str, md5: Optional[str]) -> str:
    return os.path.join(cache_dir(), _name(file_id, md5))


def get_path(file_id: str, md5: Optional[str],
             fetch: Callable[[], Iterable[bytes]]) -> str:
    """The cached file's path, fetching it first if it is not there.

    One fetch per file at a time: concurrent requests for a file not yet
    cached wait for the first one rather than all downloading it.
    """
    path = path_for(file_id, md5)
    if os.path.exists(path):
        _touch(path)
        return path
    with _lock:
        per_file = _fetching.setdefault(path, threading.Lock())
    with per_file:
        if os.path.exists(path):
            return path
        fd, partial = tempfile.mkstemp(dir=cache_dir(), suffix=".part")
        try:
            with os.fdopen(fd, "wb") as out:
                for piece in fetch():
                    out.write(piece)
            os.replace(partial, path)
        except BaseException:
            try:
                os.remove(partial)
            except OSError:
                pass
            raise
        finally:
            with _lock:
                _fetching.pop(path, None)
    _evict()
    return path


def read_all(path: str) -> bytes:
    with open(path, "rb") as handle:
        return handle.read()


def read_range(path: str, start: int, end: int) -> bytes:
    with open(path, "rb") as handle:
        handle.seek(start)
        return handle.read(end - start + 1)


def iter_file(path: str, chunk_size: int = 1024 * 1024) -> Iterator[bytes]:
    with open(path, "rb") as handle:
        while True:
            piece = handle.read(chunk_size)
            if not piece:
                return
            yield piece


def forget(file_id: str, md5: Optional[str]) -> None:
    try:
        os.remove(path_for(file_id, md5))
    except OSError:
        pass


def _touch(path: str) -> None:
    try:
        os.utime(path, None)
    except OSError:
        pass


def _evict() -> None:
    """Drop least recently used files until the cache is under its limit."""
    limit = max_bytes()
    try:
        entries = []
        total = 0
        for entry in os.scandir(cache_dir()):
            if entry.is_file() and not entry.name.endswith(".part"):
                stat = entry.stat()
                entries.append((stat.st_mtime, stat.st_size, entry.path))
                total += stat.st_size
        if total <= limit:
            return
        for _, size, path in sorted(entries):
            try:
                os.remove(path)
                total -= size
            except OSError:
                continue
            if total <= limit:
                return
    except OSError as exc:
        logger.warning("Drive cache eviction failed: %s", exc)
