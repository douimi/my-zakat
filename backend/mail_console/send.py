"""Write, reply, reply-all, forward and follow up, from a connected mailbox.

The message goes out through Resend (the domain is already verified there,
and its delivery/bounce webhooks then apply to console mail too), from the
mailbox's own address with replies coming back to it. A copy is then
appended to the mailbox's Sent folder over IMAP, so the conversation looks
the same in Outlook and on phones as it does here.

Threading headers (In-Reply-To, References) are set on replies so the
recipient's mail client keeps the conversation together, and Resend's own
Message-ID is read back so their answer finds its way into the same thread.
"""
from __future__ import annotations

import html as html_lib
import logging
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import formataddr, format_datetime, getaddresses, make_msgid

from sqlalchemy.orm import Session

import log_events as ev
from logging_config import get_logger, mask_email
from marketing import resend_client
from models import EmailOutbox, Mailbox, MailMessage, MailThread, User

from .imap import ImapError
from .parse import extract_attachment, parse_message
from .sync import open_connection, store_message

logger = get_logger(__name__)

MODES = ("new", "reply", "reply_all", "forward", "follow_up")
MAX_ATTACHMENTS_BYTES = 20 * 1024 * 1024  # Resend's limit is 40 MB after base64


class SendError(Exception):
    """The message could not be sent; nothing was recorded."""


@dataclass
class Draft:
    mode: str
    to: list[str]
    cc: list[str] = field(default_factory=list)
    bcc: list[str] = field(default_factory=list)
    subject: str = ""
    body: str = ""                      # what staff typed, plain text
    include_attachments: bool = True    # forward: carry the original's attachments
    uploads: list[tuple[str, str, bytes]] = field(default_factory=list)
    follow_up_days: int | None = None   # remind me to chase them after N days


def parse_recipients(value: str | list[str] | None) -> list[str]:
    if not value:
        return []
    items = value if isinstance(value, list) else [value]
    out = []
    for _, addr in getaddresses(items):
        addr = (addr or "").strip().lower()
        if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", addr) and addr not in out:
            out.append(addr)
    return out


def _paragraphs(text: str) -> str:
    blocks = re.split(r"\n\s*\n", (text or "").strip())
    return "".join("<p style=\"margin:0 0 12px 0\">%s</p>" % html_lib.escape(b).replace("\n", "<br>")
                   for b in blocks if b.strip())


def _body_of(html: str) -> str:
    """The inside of <body>, so a quoted email does not nest a whole document."""
    m = re.search(r"(?is)<body[^>]*>(.*)</body>", html)
    inner = m.group(1) if m else html
    return re.sub(r"(?is)<(script|style|head)[^>]*>.*?</\1>", "", inner)


def _who(name: str | None, email: str | None) -> str:
    return "%s <%s>" % (name, email) if name else (email or "")


def _quote(source: MailMessage, forward: bool) -> tuple[str, str]:
    when = source.sent_at.strftime("%a, %b %d, %Y at %H:%M UTC") if source.sent_at else ""
    original_html = _body_of(source.body_html) if source.body_html else _paragraphs(source.body_text or "")
    original_text = source.body_text or ""
    if forward:
        to = ", ".join(_who(a.get("name"), a.get("email")) for a in source.to_addrs or [])
        head = ["---------- Forwarded message ---------",
                "From: %s" % _who(source.from_name, source.from_email),
                "Date: %s" % when, "Subject: %s" % (source.subject or ""), "To: %s" % to]
        html = ("<div style=\"margin-top:16px\"><p style=\"color:#555\">%s</p>%s</div>"
                % ("<br>".join(html_lib.escape(h) for h in head), original_html))
        return html, "\n".join(head) + "\n\n" + original_text
    intro = "On %s, %s wrote:" % (when, _who(source.from_name, source.from_email))
    html = ("<div style=\"margin-top:16px\"><p style=\"color:#555\">%s</p>"
            "<blockquote style=\"margin:0 0 0 .8ex;border-left:2px solid #ccc;padding-left:1ex\">%s</blockquote></div>"
            % (html_lib.escape(intro), original_html))
    text = intro + "\n" + "\n".join("> " + line for line in original_text.splitlines())
    return html, text


def render(mailbox: Mailbox, draft: Draft, source: MailMessage | None) -> tuple[str, str]:
    html = _paragraphs(draft.body)
    text = (draft.body or "").strip()
    if mailbox.signature:
        html += "<div style=\"margin-top:16px;color:#444\">%s</div>" % _paragraphs(mailbox.signature)
        text += "\n\n" + mailbox.signature.strip()
    if source is not None and draft.mode != "new":
        qh, qt = _quote(source, forward=draft.mode == "forward")
        html += qh
        text += "\n\n" + qt
    html = ("<div style=\"font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1f2937\">"
            "%s</div>" % html)
    return html, text


def _source_attachments(mailbox: Mailbox, source: MailMessage) -> list[tuple[str, str, bytes]]:
    if not source.attachments or source.uid is None or not source.folder:
        return []
    with open_connection(mailbox) as conn:
        raw = conn.fetch_raw(source.folder, source.uid)
    if raw is None:
        return []
    out = []
    for a in source.attachments:
        got = extract_attachment(raw, a["index"])
        if got:
            out.append(got)
    return out


def _mime_copy(mailbox: Mailbox, draft: Draft, subject: str, html: str, text: str,
               headers: dict[str, str], message_id: str, files: list[tuple[str, str, bytes]]) -> bytes:
    msg = EmailMessage()
    msg["From"] = formataddr((mailbox.display_name or "", mailbox.email))
    msg["To"] = ", ".join(draft.to)
    if draft.cc:
        msg["Cc"] = ", ".join(draft.cc)
    if draft.bcc:
        msg["Bcc"] = ", ".join(draft.bcc)  # kept in our own Sent copy, like any mail client
    msg["Subject"] = subject
    msg["Date"] = format_datetime(datetime.now().astimezone())
    msg["Message-ID"] = message_id
    for k, v in headers.items():
        msg[k] = v
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    for filename, content_type, data in files:
        maintype, _, subtype = (content_type or "application/octet-stream").partition("/")
        msg.add_attachment(data, maintype=maintype, subtype=subtype or "octet-stream", filename=filename)
    return bytes(msg)


def _subject(draft: Draft, source: MailMessage | None) -> str:
    subject = (draft.subject or "").strip()
    if subject or source is None:
        return subject or "(no subject)"
    base = source.subject or ""
    prefix = "Fwd: " if draft.mode == "forward" else "Re: "
    return base if base.lower().startswith(prefix.lower().strip()) else prefix + base


def send(db: Session, mailbox: Mailbox, draft: Draft, user: User | None,
         source: MailMessage | None = None) -> MailMessage:
    if draft.mode not in MODES:
        raise SendError("Unknown action %r." % draft.mode)
    if draft.mode != "new" and source is None:
        raise SendError("This action needs the message it answers.")
    draft.to, draft.cc, draft.bcc = (parse_recipients(draft.to), parse_recipients(draft.cc),
                                     parse_recipients(draft.bcc))
    if not draft.to:
        raise SendError("Add at least one valid recipient.")
    if not (draft.body or "").strip() and draft.mode != "forward":
        raise SendError("The message is empty.")

    subject = _subject(draft, source)
    html, text = render(mailbox, draft, source)

    headers: dict[str, str] = {}
    if source is not None and draft.mode in ("reply", "reply_all", "follow_up") and source.message_id:
        refs = (source.references_header or "").split() + [source.message_id]
        headers["In-Reply-To"] = source.message_id
        headers["References"] = " ".join(refs[-20:])

    files = list(draft.uploads)
    if draft.mode == "forward" and draft.include_attachments and source is not None:
        try:
            files += _source_attachments(mailbox, source)
        except ImapError as exc:
            raise SendError("Could not fetch the original attachments: %s" % exc)
    if sum(len(f[2]) for f in files) > MAX_ATTACHMENTS_BYTES:
        raise SendError("Attachments are larger than 20 MB in total.")

    try:
        provider_id = resend_client.send_email(
            to_email=draft.to[0], to_name=None, extra_to=draft.to[1:], cc=draft.cc, bcc=draft.bcc,
            from_email=mailbox.email, from_name=mailbox.display_name or None,
            subject=subject, body_html=html, body_text=text, reply_to=mailbox.email,
            headers=headers or None,
            attachments=[resend_client.encode_attachment(n, d, t) for n, t, d in files] or None,
            tags=[{"name": "category", "value": "console"}],
        )
    except resend_client.ResendDeliveryError as exc:
        logger.event(ev.MAIL_SEND_FAILED, "Resend refused a console email", level=logging.WARNING,
                     outcome=ev.OUTCOME_FAILURE, reason=ev.REASON_EMAIL_SEND_FAILED,
                     mailbox=mask_email(mailbox.email), error=str(exc))
        raise SendError("The email was not sent: %s" % exc)

    now = datetime.utcnow()
    outbox = EmailOutbox(
        category="console", to_email=draft.to[0], from_email=mailbox.email,
        from_name=mailbox.display_name, reply_to=mailbox.email, subject=subject[:500],
        body_html=html, body_text=text, attachments=[], context={"mode": draft.mode},
        status="sent", provider_message_id=provider_id, attempts=1, sent_at=now,
    )
    db.add(outbox)
    db.flush()

    message_id = resend_client.fetch_message_id(provider_id) or make_msgid(domain=mailbox.email.split("@")[-1])
    raw = _mime_copy(mailbox, draft, subject, html, text, headers, message_id, files)

    folder = uid = None
    try:
        with open_connection(mailbox) as conn:
            folder = mailbox.sent_folder or conn.detect_sent_folder()
            if folder:
                mailbox.sent_folder = folder
                uid = conn.append(folder, raw, seen=True)
    except Exception as exc:  # sent is sent: a missing Sent copy must not undo it
        folder = None
        logger.warning("mail: sent, but could not copy to the Sent folder of %s: %s",
                       mask_email(mailbox.email), exc)

    parsed = parse_message(raw)
    msg = store_message(db, mailbox, parsed, folder=folder, uid=uid, is_read=True, direction="out",
                        outbox_id=outbox.id, sent_by_user_id=user.id if user else None)
    if msg is None:  # cannot happen with a fresh Message-ID, but never lose the send
        raise SendError("The email was sent, but could not be recorded.")
    thread = db.get(MailThread, msg.thread_id)
    thread.is_closed = False
    if draft.follow_up_days:
        thread.follow_up_at = now + timedelta(days=draft.follow_up_days)
    db.commit()
    logger.event(ev.MAIL_SENT, "staff sent an email from the console", outcome=ev.OUTCOME_SUCCESS,
                 mode=draft.mode, mailbox=mask_email(mailbox.email), recipients=len(draft.to + draft.cc + draft.bcc),
                 attachments=len(files), copied_to_sent=bool(folder))
    return msg
