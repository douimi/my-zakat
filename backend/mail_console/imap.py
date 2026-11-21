"""The IMAP connection to one mailbox.

A thin, synchronous wrapper over imaplib that speaks in the terms the console
needs (folders, UIDs, raw messages) and turns imaplib's loosely typed
responses into plain Python. Everything else in the console talks to this
class, which is what tests replace with an in-memory server.

Folder names are kept exactly as the server spells them in LIST (including
modified UTF-7), so they can be handed back without re-encoding.
"""
from __future__ import annotations

import imaplib
import re
import socket
import ssl
import time
from datetime import date, datetime, timezone

DEFAULT_IMAP_HOST = "netsol-imap-oxcs.hostingplatform.com"
DEFAULT_IMAP_PORT = 993

_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
_LIST_LINE = re.compile(rb'^\((?P<flags>[^)]*)\)\s+(?P<delim>"(?:[^"\\]|\\.)*"|NIL)\s+(?P<name>.+)$')
_UID = re.compile(rb"\bUID (\d+)")
_FLAGS = re.compile(rb"\bFLAGS \(([^)]*)\)")
_APPENDUID = re.compile(rb"APPENDUID (\d+) (\d+)")
_SENT_NAMES = ("sent", "sent items", "sent messages", "sent mail", "envoyés", "elements envoyés",
               "éléments envoyés", "gesendet", "enviados")


class ImapError(Exception):
    """The server could not be reached, or refused an operation."""


class ImapAuthError(ImapError):
    """The username or password was refused."""


def quote_folder(name: str) -> str:
    if name.upper() == "INBOX":
        return "INBOX"
    return '"%s"' % name.replace("\\", "\\\\").replace('"', '\\"')


def imap_date(d: date) -> str:
    return "%02d-%s-%04d" % (d.day, _MONTHS[d.month - 1], d.year)


def parse_list_line(line) -> tuple[set[str], str] | None:
    if isinstance(line, tuple):  # name sent as a literal
        head, literal = line[0], line[1]
        m = _LIST_LINE.match(head.rstrip() + b' "x"')
        if not m:
            return None
        flags = {f.decode().lower() for f in m.group("flags").split()}
        return flags, literal.decode("utf-8", "replace")
    if not isinstance(line, (bytes, bytearray)):
        return None
    m = _LIST_LINE.match(bytes(line).strip())
    if not m:
        return None
    flags = {f.decode().lower() for f in m.group("flags").split()}
    name = m.group("name").decode("utf-8", "replace").strip()
    if name.startswith('"') and name.endswith('"'):
        name = name[1:-1].replace('\\"', '"').replace("\\\\", "\\")
    return flags, name


def pick_sent_folder(folders: list[tuple[set[str], str]]) -> str | None:
    """The Sent folder: the one flagged \\Sent, else the usual names."""
    for flags, name in folders:
        if "\\sent" in flags:
            return name
    by_lower = {name.lower(): name for _, name in folders}
    for candidate in _SENT_NAMES:
        for prefix in ("", "inbox.", "inbox/"):
            if prefix + candidate in by_lower:
                return by_lower[prefix + candidate]
    for _, name in folders:
        if re.split(r"[./]", name)[-1].lower().startswith("sent"):
            return name
    return None


def parse_fetch(data) -> list[tuple[int, set[str], bytes, datetime | None]]:
    """imaplib's FETCH response -> [(uid, flags, raw, internaldate)]."""
    out = []
    current = None
    for item in data or []:
        if isinstance(item, tuple) and len(item) >= 2:
            meta, raw = item[0], item[1]
            uid = _UID.search(meta)
            flags = _FLAGS.search(meta)
            idate = None
            try:
                tt = imaplib.Internaldate2tuple(meta)
                if tt:
                    idate = datetime.fromtimestamp(time.mktime(tt), tz=timezone.utc).replace(tzinfo=None)
            except Exception:
                pass
            current = [int(uid.group(1)) if uid else None,
                       set(flags.group(1).decode().split()) if flags else None, raw, idate]
            out.append(current)
        elif isinstance(item, (bytes, bytearray)) and current is not None:
            # Some servers send FLAGS (or UID) after the message literal.
            if current[1] is None:
                flags = _FLAGS.search(item)
                if flags:
                    current[1] = set(flags.group(1).decode().split())
            if current[0] is None:
                uid = _UID.search(item)
                if uid:
                    current[0] = int(uid.group(1))
    return [(u, f or set(), r, d) for u, f, r, d in out if u is not None]


class MailboxConnection:
    """One logged-in IMAP session. Use as a context manager."""

    def __init__(self, host: str, port: int, username: str, password: str, timeout: int = 30):
        self.host, self.port, self.username, self.password = host, port, username, password
        self.timeout = timeout
        self.imap: imaplib.IMAP4 | None = None
        self._selected: tuple[str, bool] | None = None

    def __enter__(self) -> "MailboxConnection":
        try:
            self.imap = imaplib.IMAP4_SSL(self.host, self.port, timeout=self.timeout)
        except (OSError, socket.timeout, ssl.SSLError, imaplib.IMAP4.error) as exc:
            raise ImapError("Could not reach the mail server %s:%s (%s)" % (self.host, self.port, exc)) from exc
        try:
            self.imap.login(self.username, self.password)
        except imaplib.IMAP4.error as exc:
            self._close()
            raise ImapAuthError("The mail server refused the username or password.") from exc
        except (OSError, socket.timeout) as exc:
            self._close()
            raise ImapError("The mail server stopped responding during sign-in.") from exc
        return self

    def __exit__(self, *exc) -> None:
        self._close()

    def _close(self) -> None:
        if self.imap is None:
            return
        try:
            self.imap.logout()
        except Exception:
            pass
        self.imap = None

    def _ok(self, typ, data, what: str):
        if typ != "OK":
            detail = data[0].decode("utf-8", "replace") if data and isinstance(data[0], bytes) else data
            raise ImapError("%s failed: %s" % (what, detail))
        return data

    def _call(self, fn, *args, what: str = "IMAP command"):
        try:
            typ, data = fn(*args)
        except imaplib.IMAP4.abort as exc:
            raise ImapError("The mail server closed the connection (%s)." % exc) from exc
        except imaplib.IMAP4.error as exc:
            raise ImapError("%s failed: %s" % (what, exc)) from exc
        except (OSError, socket.timeout) as exc:
            raise ImapError("The mail server stopped responding.") from exc
        return self._ok(typ, data, what)

    # ── folders ────────────────────────────────────────────────────────
    def list_folders(self) -> list[tuple[set[str], str]]:
        data = self._call(self.imap.list, what="LIST")
        return [p for p in (parse_list_line(line) for line in data) if p]

    def detect_sent_folder(self) -> str | None:
        return pick_sent_folder(self.list_folders())

    def select(self, folder: str, readonly: bool = True) -> int | None:
        """Open a folder; returns its UIDVALIDITY."""
        self._call(self.imap.select, quote_folder(folder), readonly, what="Opening %s" % folder)
        self._selected = (folder, readonly)
        _, data = self.imap.response("UIDVALIDITY")
        try:
            return int(data[0]) if data and data[0] is not None else None
        except (TypeError, ValueError):
            return None

    def _ensure(self, folder: str, writable: bool) -> None:
        if self._selected and self._selected[0] == folder and (not writable or not self._selected[1]):
            return
        self.select(folder, readonly=not writable)

    # ── reading ────────────────────────────────────────────────────────
    def search_uids(self, after_uid: int = 0, since: date | None = None) -> list[int]:
        """UIDs in the selected folder above after_uid (or since a date, first time)."""
        if after_uid:
            data = self._call(self.imap.uid, "SEARCH", None, "UID", "%d:*" % (after_uid + 1), what="SEARCH")
        elif since:
            data = self._call(self.imap.uid, "SEARCH", None, "SINCE", imap_date(since), what="SEARCH")
        else:
            data = self._call(self.imap.uid, "SEARCH", None, "ALL", what="SEARCH")
        uids = sorted({int(x) for x in (data[0] or b"").split()}) if data else []
        # "n:*" always matches the highest UID, even when it is below n.
        return [u for u in uids if u > after_uid]

    def fetch_messages(self, uids: list[int]) -> list[tuple[int, set[str], bytes, datetime | None]]:
        if not uids:
            return []
        data = self._call(self.imap.uid, "FETCH", ",".join(map(str, uids)),
                          "(UID FLAGS INTERNALDATE BODY.PEEK[])", what="FETCH")
        return parse_fetch(data)

    def fetch_flags(self, from_uid: int) -> dict[int, set[str]]:
        data = self._call(self.imap.uid, "FETCH", "%d:*" % max(from_uid, 1), "(UID FLAGS)", what="FETCH FLAGS")
        out = {}
        for item in data or []:
            line = item[0] if isinstance(item, tuple) else item
            if not isinstance(line, (bytes, bytearray)):
                continue
            uid, flags = _UID.search(line), _FLAGS.search(line)
            if uid:
                out[int(uid.group(1))] = set(flags.group(1).decode().split()) if flags else set()
        return out

    def fetch_raw(self, folder: str, uid: int) -> bytes | None:
        self._ensure(folder, writable=False)
        found = self.fetch_messages([uid])
        return found[0][2] if found else None

    # ── writing ────────────────────────────────────────────────────────
    def mark_seen(self, folder: str, uids: list[int]) -> None:
        if not uids:
            return
        self._ensure(folder, writable=True)
        self._call(self.imap.uid, "STORE", ",".join(map(str, uids)), "+FLAGS", "(\\Seen)", what="STORE")

    def append(self, folder: str, raw: bytes, seen: bool = True) -> int | None:
        """Put a message in a folder (our sent copy). Returns its UID if the server says."""
        flags = "(\\Seen)" if seen else None
        data = self._call(self.imap.append, quote_folder(folder), flags,
                          imaplib.Time2Internaldate(time.time()), raw, what="APPEND")
        m = _APPENDUID.search(data[0] if data and isinstance(data[0], bytes) else b"")
        return int(m.group(2)) if m else None
