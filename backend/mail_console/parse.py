"""One raw RFC 822 message -> the fields the console stores.

Real-world mail is messy: wrong charsets, missing dates, HTML-only bodies,
megabyte newsletters. Every step here degrades to something displayable
rather than raising, because one unparseable message must never stop a
mailbox from syncing.
"""
from __future__ import annotations

import email
import email.policy
import html as html_lib
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email.header import decode_header, make_header
from email.message import Message
from email.utils import getaddresses, parsedate_to_datetime

MAX_HTML = 1_000_000
MAX_TEXT = 300_000
SNIPPET_LEN = 200

_MSGID = re.compile(r"<[^<>\s]+>")
_SUBJECT_PREFIX = re.compile(r"^\s*((re|fw|fwd|tr|aw|wg|rv|sv|antw|ref)\s*(\[\d+\])?\s*:\s*)+", re.I)


@dataclass
class Parsed:
    message_id: str | None
    in_reply_to: str | None
    references: list[str]
    from_email: str | None
    from_name: str | None
    to: list[dict]
    cc: list[dict]
    reply_to: list[dict]
    subject: str
    sent_at: datetime | None
    body_text: str | None
    body_html: str | None
    snippet: str
    attachments: list[dict] = field(default_factory=list)


def _decode(value) -> str:
    if value is None:
        return ""
    try:
        return str(make_header(decode_header(str(value))))
    except Exception:
        return str(value)


def _addresses(values) -> list[dict]:
    out = []
    for name, addr in getaddresses([_decode(v) for v in values if v]):
        addr = (addr or "").strip()
        if "@" in addr:
            out.append({"name": name.strip() or None, "email": addr.lower()})
    return out


def message_ids(value) -> list[str]:
    """Every <id@host> in a header, in order."""
    return _MSGID.findall(str(value or ""))


def subject_key(subject: str | None) -> str:
    """The subject without Re:/Fwd: prefixes, lowercased, for grouping."""
    s = _SUBJECT_PREFIX.sub("", subject or "")
    return re.sub(r"\s+", " ", s).strip().lower()[:255]


def _content(part: Message) -> str:
    try:
        return part.get_content()
    except Exception:
        payload = part.get_payload(decode=True) or b""
        charset = part.get_content_charset() or "utf-8"
        try:
            return payload.decode(charset, errors="replace")
        except LookupError:
            return payload.decode("utf-8", errors="replace")


def html_to_text(html: str) -> str:
    text = re.sub(r"(?is)<(script|style|head)[^>]*>.*?</\1>", " ", html)
    text = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>|</li>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html_lib.unescape(text)
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    return re.sub(r"\n\s*\n+", "\n\n", text).strip()


def make_snippet(text: str | None) -> str:
    return re.sub(r"\s+", " ", text or "").strip()[:SNIPPET_LEN]


def _is_attachment(part: Message) -> bool:
    if part.is_multipart():
        return False
    disposition = (part.get_content_disposition() or "").lower()
    if disposition == "attachment":
        return True
    if part.get_filename() and part.get_content_maintype() != "text":
        return True  # inline images and other named parts
    return False


def attachment_parts(msg: Message) -> list[Message]:
    """The attachments in a stable order; their index is how we fetch one later."""
    return [p for p in msg.walk() if _is_attachment(p)]


def _utc_naive(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def parse_message(raw: bytes, fallback_date: datetime | None = None) -> Parsed:
    msg = email.message_from_bytes(raw, policy=email.policy.default)

    html = text = None
    try:
        part = msg.get_body(preferencelist=("html",))
        if part is not None and not _is_attachment(part):
            html = _content(part)
        part = msg.get_body(preferencelist=("plain",))
        if part is not None and not _is_attachment(part):
            text = _content(part)
    except Exception:
        pass
    if html is None and text is None and not msg.is_multipart():
        body = _content(msg)
        if msg.get_content_subtype() == "html":
            html = body
        else:
            text = body
    if html and len(html) > MAX_HTML:
        html = None  # too big to render usefully; the text version stands in
    if text is None and html:
        text = html_to_text(html)
    if text and len(text) > MAX_TEXT:
        text = text[:MAX_TEXT] + "\n[…]"

    try:
        sent_at = parsedate_to_datetime(str(msg["Date"])) if msg["Date"] else None
    except Exception:
        sent_at = None

    froms = _addresses(msg.get_all("From", []))
    attachments = []
    for i, part in enumerate(attachment_parts(msg)):
        payload = part.get_payload(decode=True) or b""
        attachments.append({
            "index": i,
            "filename": _decode(part.get_filename()) or "attachment-%d" % (i + 1),
            "content_type": part.get_content_type(),
            "size": len(payload),
        })

    in_reply_to = message_ids(msg["In-Reply-To"])
    return Parsed(
        message_id=(message_ids(msg["Message-ID"]) or [None])[0],
        in_reply_to=in_reply_to[0] if in_reply_to else None,
        references=message_ids(msg["References"]),
        from_email=froms[0]["email"] if froms else None,
        from_name=froms[0]["name"] if froms else None,
        to=_addresses(msg.get_all("To", [])),
        cc=_addresses(msg.get_all("Cc", [])),
        reply_to=_addresses(msg.get_all("Reply-To", [])),
        subject=_decode(msg["Subject"]).strip(),
        sent_at=_utc_naive(sent_at) or _utc_naive(fallback_date),
        body_text=text,
        body_html=html,
        snippet=make_snippet(text),
        attachments=attachments,
    )


def extract_attachment(raw: bytes, index: int) -> tuple[str, str, bytes] | None:
    """(filename, content_type, bytes) of the index-th attachment, or None."""
    msg = email.message_from_bytes(raw, policy=email.policy.default)
    parts = attachment_parts(msg)
    if index < 0 or index >= len(parts):
        return None
    part = parts[index]
    return (
        _decode(part.get_filename()) or "attachment-%d" % (index + 1),
        part.get_content_type(),
        part.get_payload(decode=True) or b"",
    )
