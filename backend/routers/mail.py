"""Mail console API: connected mailboxes, conversations, and sending.

Admin only: these are the organisation's mailboxes, with donors' and
partners' correspondence in them.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import String, and_, cast, func, or_
from sqlalchemy.orm import Session

import log_events as ev
from auth_utils import get_current_admin
from database import SessionLocal, get_db
from http_headers import content_disposition
from logging_config import get_logger, mask_email
from mail_console import send as mail_send
from mail_console.crypto import encrypt_password
from mail_console.imap import DEFAULT_IMAP_HOST, DEFAULT_IMAP_PORT, ImapAuthError, ImapError, MailboxConnection
from mail_console.parse import extract_attachment
from mail_console.sync import open_connection, sync_mailbox
from models import EmailEvent, EmailOutbox, Mailbox, MailMessage, MailThread, User

logger = get_logger(__name__)
router = APIRouter()

VIEWS = ("needs_reply", "awaiting", "follow_up", "closed", "all")
MAX_UPLOAD = 20 * 1024 * 1024


# ── serializers ────────────────────────────────────────────────────────────

def _iso(dt):
    return dt.isoformat() + "Z" if dt else None


def thread_state(t: MailThread, now: datetime) -> str:
    if t.is_closed:
        return "closed"
    if t.follow_up_at and t.follow_up_at <= now:
        return "follow_up"
    return "needs_reply" if t.last_direction == "in" else "awaiting"


def mailbox_out(m: Mailbox, counts: dict | None = None) -> dict:
    return {
        "id": m.id, "email": m.email, "display_name": m.display_name, "signature": m.signature,
        "imap_host": m.imap_host, "imap_port": m.imap_port, "imap_username": m.imap_username,
        "sent_folder": m.sent_folder, "import_since": m.import_since.isoformat() if m.import_since else None,
        "is_active": m.is_active, "last_sync_at": _iso(m.last_sync_at), "last_sync_error": m.last_sync_error,
        "syncing": bool(m.sync_started_at and datetime.utcnow() - m.sync_started_at < timedelta(minutes=10)),
        "counts": counts or {},
    }


def thread_out(t: MailThread, now: datetime) -> dict:
    return {
        "id": t.id, "mailbox_id": t.mailbox_id, "subject": t.subject or "(no subject)",
        "counterpart_email": t.counterpart_email, "counterpart_name": t.counterpart_name,
        "last_message_at": _iso(t.last_message_at), "last_direction": t.last_direction,
        "message_count": t.message_count, "unread_count": t.unread_count, "snippet": t.snippet,
        "is_closed": t.is_closed, "follow_up_at": _iso(t.follow_up_at), "state": thread_state(t, now),
    }


def message_out(m: MailMessage, delivery: dict, senders: dict) -> dict:
    return {
        "id": m.id, "direction": m.direction, "from_email": m.from_email, "from_name": m.from_name,
        "to": m.to_addrs or [], "cc": m.cc_addrs or [], "reply_to": m.reply_to_addrs or [],
        "subject": m.subject, "sent_at": _iso(m.sent_at), "snippet": m.snippet,
        "body_text": m.body_text, "body_html": m.body_html, "attachments": m.attachments or [],
        "is_read": m.is_read, "message_id": m.message_id,
        "delivery": delivery.get(m.outbox_id) if m.outbox_id else None,
        "sent_by": senders.get(m.sent_by_user_id),
        "in_sent_folder": m.uid is not None,
    }


def _mailbox_or_404(db: Session, mailbox_id: int) -> Mailbox:
    m = db.get(Mailbox, mailbox_id)
    if not m:
        raise HTTPException(status_code=404, detail="Mailbox not found")
    return m


def _thread_or_404(db: Session, thread_id: int) -> MailThread:
    t = db.get(MailThread, thread_id)
    if not t:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return t


def _view_filter(view: str, now: datetime):
    open_ = MailThread.is_closed.is_(False)
    return {
        "needs_reply": and_(open_, MailThread.last_direction == "in"),
        "awaiting": and_(open_, MailThread.last_direction == "out"),
        "follow_up": and_(open_, MailThread.follow_up_at.isnot(None), MailThread.follow_up_at <= now),
        "closed": MailThread.is_closed.is_(True),
        "all": None,
    }[view]


def _counts(db: Session, mailbox_id: Optional[int], now: datetime) -> dict:
    base = db.query(func.count(MailThread.id))
    if mailbox_id:
        base = base.filter(MailThread.mailbox_id == mailbox_id)
    out = {}
    for view in VIEWS:
        f = _view_filter(view, now)
        out[view] = (base.filter(f) if f is not None else base).scalar() or 0
    q = db.query(func.coalesce(func.sum(MailThread.unread_count), 0)).filter(MailThread.is_closed.is_(False))
    if mailbox_id:
        q = q.filter(MailThread.mailbox_id == mailbox_id)
    out["unread"] = int(q.scalar() or 0)
    return out


# ── mailboxes ──────────────────────────────────────────────────────────────

class MailboxCreate(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1)
    display_name: Optional[str] = None
    signature: Optional[str] = None
    imap_username: Optional[str] = None
    imap_host: Optional[str] = None
    imap_port: Optional[int] = None
    import_days: int = Field(90, ge=1, le=3650)


class MailboxUpdate(BaseModel):
    display_name: Optional[str] = None
    signature: Optional[str] = None
    password: Optional[str] = None
    imap_username: Optional[str] = None
    imap_host: Optional[str] = None
    imap_port: Optional[int] = None
    is_active: Optional[bool] = None


def _check_login(host: str, port: int, username: str, password: str) -> Optional[str]:
    """Sign in once; returns the Sent folder. Raises 400 with a readable reason."""
    try:
        with MailboxConnection(host, port, username, password, timeout=20) as conn:
            return conn.detect_sent_folder()
    except ImapAuthError:
        raise HTTPException(status_code=400, detail=(
            "The mail server refused this email/password. Check the password, and that IMAP "
            "access is enabled for this mailbox at Network Solutions."))
    except ImapError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def _run_sync(mailbox_id: int) -> None:
    db = SessionLocal()
    try:
        m = db.get(Mailbox, mailbox_id)
        if m and m.is_active:
            sync_mailbox(db, m)
    finally:
        db.close()


@router.get("/mailboxes")
def list_mailboxes(db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    now = datetime.utcnow()
    return [mailbox_out(m, _counts(db, m.id, now)) for m in db.query(Mailbox).order_by(Mailbox.email).all()]


@router.post("/mailboxes", status_code=201)
def connect_mailbox(payload: MailboxCreate, background: BackgroundTasks,
                    db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    email_addr = payload.email.strip().lower()
    if "@" not in email_addr:
        raise HTTPException(status_code=422, detail="Enter a full email address.")
    if db.query(Mailbox).filter(func.lower(Mailbox.email) == email_addr).first():
        raise HTTPException(status_code=409, detail="This mailbox is already connected.")
    host = (payload.imap_host or DEFAULT_IMAP_HOST).strip()
    port = payload.imap_port or DEFAULT_IMAP_PORT
    username = (payload.imap_username or email_addr).strip()
    sent_folder = _check_login(host, port, username, payload.password)

    m = Mailbox(email=email_addr, display_name=(payload.display_name or "").strip() or None,
                signature=payload.signature, imap_host=host, imap_port=port, imap_username=username,
                imap_password_enc=encrypt_password(payload.password), sent_folder=sent_folder,
                import_since=date.today() - timedelta(days=payload.import_days), is_active=True)
    db.add(m)
    db.commit()
    db.refresh(m)
    logger.event(ev.MAIL_MAILBOX_CONNECTED, "a mailbox was connected to the console",
                 outcome=ev.OUTCOME_SUCCESS, mailbox=mask_email(m.email), actor=admin.email)
    background.add_task(_run_sync, m.id)
    return mailbox_out(m)


@router.patch("/mailboxes/{mailbox_id}")
def update_mailbox(mailbox_id: int, payload: MailboxUpdate, background: BackgroundTasks,
                   db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    m = _mailbox_or_404(db, mailbox_id)
    data = payload.dict(exclude_unset=True)
    for key in ("display_name", "signature", "is_active"):
        if key in data:
            setattr(m, key, data[key])
    connection_changed = any(k in data and data[k] for k in ("password", "imap_username", "imap_host", "imap_port"))
    if connection_changed:
        host = (data.get("imap_host") or m.imap_host).strip()
        port = data.get("imap_port") or m.imap_port
        username = (data.get("imap_username") or m.imap_username).strip()
        if data.get("password"):
            password = data["password"]
        else:
            from mail_console.crypto import PasswordUnreadable, decrypt_password
            try:
                password = decrypt_password(m.imap_password_enc)
            except PasswordUnreadable as exc:
                raise HTTPException(status_code=400, detail=str(exc))
        m.sent_folder = _check_login(host, port, username, password) or m.sent_folder
        m.imap_host, m.imap_port, m.imap_username = host, port, username
        m.imap_password_enc = encrypt_password(password)
        m.last_sync_error = None
        logger.event(ev.MAIL_MAILBOX_CONNECTED, "a mailbox was re-authenticated",
                     outcome=ev.OUTCOME_SUCCESS, mailbox=mask_email(m.email), actor=admin.email)
    db.commit()
    if connection_changed and m.is_active:
        background.add_task(_run_sync, m.id)
    return mailbox_out(m, _counts(db, m.id, datetime.utcnow()))


@router.delete("/mailboxes/{mailbox_id}", status_code=204)
def disconnect_mailbox(mailbox_id: int, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    """Removes the mailbox and its copies from the console. The mail itself
    stays untouched at the mail server."""
    m = _mailbox_or_404(db, mailbox_id)
    db.query(MailMessage).filter(MailMessage.mailbox_id == m.id).delete(synchronize_session=False)
    db.query(MailThread).filter(MailThread.mailbox_id == m.id).delete(synchronize_session=False)
    db.delete(m)
    db.commit()
    return Response(status_code=204)


@router.post("/mailboxes/{mailbox_id}/sync", status_code=202)
def sync_now(mailbox_id: int, background: BackgroundTasks,
             db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    m = _mailbox_or_404(db, mailbox_id)
    background.add_task(_run_sync, m.id)
    return {"queued": True}


# ── conversations ──────────────────────────────────────────────────────────

@router.get("/threads")
def list_threads(
    mailbox_id: Optional[int] = None,
    view: str = "needs_reply",
    q: Optional[str] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    unread: bool = False,
    page: int = 1,
    page_size: int = 50,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    if view not in VIEWS:
        raise HTTPException(status_code=422, detail="Unknown view")
    now = datetime.utcnow()
    query = db.query(MailThread)
    if mailbox_id:
        query = query.filter(MailThread.mailbox_id == mailbox_id)
    f = _view_filter(view, now)
    if f is not None:
        query = query.filter(f)
    if unread:
        query = query.filter(MailThread.unread_count > 0)
    if date_from:
        query = query.filter(MailThread.last_message_at >= datetime.combine(date_from, datetime.min.time()))
    if date_to:
        query = query.filter(MailThread.last_message_at < datetime.combine(date_to + timedelta(days=1),
                                                                           datetime.min.time()))
    if q and q.strip():
        like = "%%%s%%" % q.strip().lower()
        in_messages = (db.query(MailMessage.thread_id).filter(or_(
            func.lower(MailMessage.from_email).like(like),
            func.lower(MailMessage.from_name).like(like),
            func.lower(cast(MailMessage.to_addrs, String)).like(like),
            func.lower(cast(MailMessage.cc_addrs, String)).like(like),
            func.lower(MailMessage.subject).like(like),
            func.lower(MailMessage.body_text).like(like),
        )))
        query = query.filter(or_(
            func.lower(MailThread.subject).like(like),
            func.lower(MailThread.counterpart_email).like(like),
            func.lower(MailThread.counterpart_name).like(like),
            MailThread.id.in_(in_messages),
        ))
    total = query.count()
    page_size = max(1, min(page_size, 200))
    rows = (query.order_by(MailThread.last_message_at.desc().nullslast(), MailThread.id.desc())
            .offset((max(page, 1) - 1) * page_size).limit(page_size).all())
    return {"items": [thread_out(t, now) for t in rows], "total": total,
            "counts": _counts(db, mailbox_id, now)}


@router.get("/threads/{thread_id}")
def get_thread(thread_id: int, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    t = _thread_or_404(db, thread_id)
    msgs = (db.query(MailMessage).filter(MailMessage.thread_id == t.id)
            .order_by(MailMessage.sent_at.asc(), MailMessage.id.asc()).all())

    outbox_ids = [m.outbox_id for m in msgs if m.outbox_id]
    delivery = {}
    if outbox_ids:
        for oid, status in db.query(EmailOutbox.id, EmailOutbox.status).filter(EmailOutbox.id.in_(outbox_ids)):
            delivery[oid] = {"status": "accepted" if status == "sent" else status, "at": None}
        rank = {"delivered": 1, "bounce": 3, "complaint": 3}
        for e in (db.query(EmailEvent).filter(EmailEvent.outbox_id.in_(outbox_ids))
                  .order_by(EmailEvent.occurred_at.asc())):
            if e.event_type in rank:
                current = delivery.get(e.outbox_id) or {}
                if rank[e.event_type] >= rank.get(current.get("status"), 0):
                    delivery[e.outbox_id] = {"status": e.event_type, "at": _iso(e.occurred_at)}
    user_ids = {m.sent_by_user_id for m in msgs if m.sent_by_user_id}
    senders = {u.id: (u.name or u.email)
               for u in db.query(User).filter(User.id.in_(user_ids))} if user_ids else {}

    mailbox = db.get(Mailbox, t.mailbox_id)
    return {
        "thread": thread_out(t, datetime.utcnow()),
        "mailbox": {"id": mailbox.id, "email": mailbox.email, "display_name": mailbox.display_name},
        "messages": [message_out(m, delivery, senders) for m in msgs],
    }


def _mark_seen_on_server(mailbox_id: int, folder: str, uids: List[int]) -> None:
    db = SessionLocal()
    try:
        mailbox = db.get(Mailbox, mailbox_id)
        if mailbox:
            with open_connection(mailbox) as conn:
                conn.mark_seen(folder, uids)
    except Exception as exc:  # the console is already right; the server catches up next time
        logger.info("mail: could not mark messages read on the server: %s", exc)
    finally:
        db.close()


@router.post("/threads/{thread_id}/read")
def mark_read(thread_id: int, background: BackgroundTasks,
              db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    t = _thread_or_404(db, thread_id)
    unread = (db.query(MailMessage)
              .filter(MailMessage.thread_id == t.id, MailMessage.direction == "in", MailMessage.is_read.is_(False))
              .all())
    by_folder: dict = {}
    for m in unread:
        m.is_read = True
        if m.uid is not None and m.folder:
            by_folder.setdefault(m.folder, []).append(m.uid)
    t.unread_count = 0
    db.commit()
    for folder, uids in by_folder.items():
        background.add_task(_mark_seen_on_server, t.mailbox_id, folder, uids)
    return thread_out(t, datetime.utcnow())


class ThreadUpdate(BaseModel):
    is_closed: Optional[bool] = None
    follow_up_at: Optional[datetime] = None


@router.patch("/threads/{thread_id}")
def update_thread(thread_id: int, payload: ThreadUpdate,
                  db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    t = _thread_or_404(db, thread_id)
    data = payload.dict(exclude_unset=True)
    if "is_closed" in data and data["is_closed"] is not None:
        t.is_closed = data["is_closed"]
    if "follow_up_at" in data:
        fu = data["follow_up_at"]
        t.follow_up_at = fu.replace(tzinfo=None) - (fu.utcoffset() or timedelta(0)) if fu and fu.tzinfo else fu
    db.commit()
    return thread_out(t, datetime.utcnow())


class BulkUpdate(BaseModel):
    ids: List[int]
    is_closed: bool


@router.post("/threads/bulk")
def bulk_update(payload: BulkUpdate, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    n = (db.query(MailThread).filter(MailThread.id.in_(payload.ids[:500]))
         .update({MailThread.is_closed: payload.is_closed}, synchronize_session=False))
    db.commit()
    return {"updated": n}


# ── sending ────────────────────────────────────────────────────────────────

@router.post("/send", status_code=201)
async def send_message(
    mailbox_id: int = Form(...),
    mode: str = Form("new"),
    source_message_id: Optional[int] = Form(None),
    to: str = Form(""),
    cc: str = Form(""),
    bcc: str = Form(""),
    subject: str = Form(""),
    body: str = Form(""),
    include_attachments: bool = Form(True),
    follow_up_days: Optional[int] = Form(None),
    files: List[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    from starlette.concurrency import run_in_threadpool

    mailbox = _mailbox_or_404(db, mailbox_id)
    if not mailbox.is_active:
        raise HTTPException(status_code=400, detail="This mailbox is paused. Turn it back on to send from it.")
    source = None
    if source_message_id:
        source = db.get(MailMessage, source_message_id)
        if not source or source.mailbox_id != mailbox.id:
            raise HTTPException(status_code=404, detail="The message being answered was not found")
    uploads, total = [], 0
    for f in files or []:
        data = await f.read()
        total += len(data)
        if total > MAX_UPLOAD:
            raise HTTPException(status_code=413, detail="Attachments are larger than 20 MB in total.")
        uploads.append((f.filename or "attachment", f.content_type or "application/octet-stream", data))

    draft = mail_send.Draft(mode=mode, to=to, cc=cc, bcc=bcc, subject=subject, body=body,
                            include_attachments=include_attachments, uploads=uploads,
                            follow_up_days=follow_up_days if follow_up_days and follow_up_days > 0 else None)
    try:
        msg = await run_in_threadpool(mail_send.send, db, mailbox, draft, admin, source)
    except mail_send.SendError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message_id": msg.id, "thread_id": msg.thread_id, "copied_to_sent": msg.uid is not None}


# ── attachments ────────────────────────────────────────────────────────────

@router.get("/messages/{message_id}/attachments/{index}")
def download_attachment(message_id: int, index: int,
                        db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    m = db.get(MailMessage, message_id)
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    if m.uid is None or not m.folder:
        raise HTTPException(status_code=404, detail="This message is not on the mail server, so its "
                                                    "attachments cannot be fetched.")
    mailbox = db.get(Mailbox, m.mailbox_id)
    try:
        with open_connection(mailbox) as conn:
            raw = conn.fetch_raw(m.folder, m.uid)
    except ImapError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    got = extract_attachment(raw, index) if raw else None
    if not got:
        raise HTTPException(status_code=404, detail="Attachment not found (the message may have been "
                                                    "deleted from the mailbox).")
    filename, content_type, data = got
    return Response(content=data, media_type=content_type or "application/octet-stream",
                    headers={"Content-Disposition": content_disposition(filename),
                             "Cache-Control": "private, no-store"})
