"""Import new mail from each mailbox and group it into conversations.

Each run reads the inbox and the Sent folder from where the last run stopped
(per-folder UID, reset if the server's UIDVALIDITY changes), at most
MAX_PER_FOLDER messages per folder so a first import of a busy mailbox is
spread over several runs instead of one that times out. It also refreshes the
read/unread flags of recent inbox mail, so reading a message in Outlook
clears it in the console too.

Grouping into conversations, in order of confidence:
  1. the message names a message we already have (In-Reply-To / References);
  2. it is a reply (has those headers, or a Re:/Fwd: subject) with the same
     subject and the same correspondent in the last 60 days;
  3. otherwise it starts a conversation.

A message already stored (same Message-ID in the mailbox) is not stored
twice: that is how our own sent copy, appended to Sent, is recognised when
the sync reads it back.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

import log_events as ev
from logging_config import get_logger, mask_email
from models import Mailbox, MailFolderState, MailMessage, MailThread

from .crypto import PasswordUnreadable, decrypt_password
from .imap import ImapAuthError, ImapError, MailboxConnection
from .parse import Parsed, parse_message, subject_key

logger = get_logger(__name__)

MAX_PER_FOLDER = 300
BATCH = 25
LOCK_TTL = timedelta(minutes=10)
FLAG_REFRESH_WINDOW = timedelta(days=30)
SUBJECT_MATCH_WINDOW = timedelta(days=60)


def open_connection(mailbox: Mailbox) -> MailboxConnection:
    """The IMAP session for a mailbox. Tests replace this."""
    return MailboxConnection(mailbox.imap_host, mailbox.imap_port, mailbox.imap_username,
                             decrypt_password(mailbox.imap_password_enc))


# ── conversations ──────────────────────────────────────────────────────────

def _counterpart(mailbox: Mailbox, direction: str, p: Parsed) -> tuple[str | None, str | None]:
    own = mailbox.email.lower()
    if direction == "in":
        return p.from_email, p.from_name
    for a in p.to + p.cc:
        if a["email"] != own:
            return a["email"], a["name"]
    return (p.to[0]["email"], p.to[0]["name"]) if p.to else (None, None)


def _is_reply(p: Parsed) -> bool:
    return bool(p.in_reply_to or p.references) or subject_key(p.subject) != (p.subject or "").strip().lower()


def find_thread(db: Session, mailbox: Mailbox, p: Parsed, counterpart: str | None) -> MailThread | None:
    refs = [r for r in ([p.in_reply_to] if p.in_reply_to else []) + list(reversed(p.references)) if r]
    if refs:
        hit = (db.query(MailMessage.thread_id)
               .filter(MailMessage.mailbox_id == mailbox.id, MailMessage.message_id.in_(refs))
               .first())
        if hit:
            return db.get(MailThread, hit[0])
    key = subject_key(p.subject)
    if key and counterpart and _is_reply(p):
        since = (p.sent_at or datetime.utcnow()) - SUBJECT_MATCH_WINDOW
        return (db.query(MailThread)
                .filter(MailThread.mailbox_id == mailbox.id, MailThread.subject_key == key,
                        MailThread.counterpart_email == counterpart, MailThread.last_message_at >= since)
                .order_by(MailThread.last_message_at.desc())
                .first())
    return None


def refresh_thread(db: Session, thread: MailThread) -> None:
    """Recompute what the list shows from the messages themselves."""
    db.flush()
    msgs = (db.query(MailMessage).filter(MailMessage.thread_id == thread.id)
            .order_by(MailMessage.sent_at.asc(), MailMessage.id.asc()).all())
    if not msgs:
        return
    last = msgs[-1]
    thread.message_count = len(msgs)
    thread.unread_count = sum(1 for m in msgs if m.direction == "in" and not m.is_read)
    thread.last_message_at = last.sent_at
    thread.last_direction = last.direction
    thread.snippet = last.snippet
    thread.subject = thread.subject or msgs[0].subject


def store_message(db: Session, mailbox: Mailbox, p: Parsed, *, folder: str | None, uid: int | None,
                  is_read: bool, direction: str | None = None, **extra) -> MailMessage | None:
    """Store one message in its conversation. None when we already have it."""
    if p.message_id:
        existing = (db.query(MailMessage)
                    .filter(MailMessage.mailbox_id == mailbox.id, MailMessage.message_id == p.message_id)
                    .first())
        if existing:
            if existing.uid is None and uid is not None:  # our own sent copy, read back
                existing.folder, existing.uid = folder, uid
            return None

    direction = direction or ("out" if (p.from_email or "") == mailbox.email.lower() else "in")
    counterpart, counterpart_name = _counterpart(mailbox, direction, p)
    thread = find_thread(db, mailbox, p, counterpart)
    if thread is None:
        thread = MailThread(mailbox_id=mailbox.id, subject=p.subject, subject_key=subject_key(p.subject),
                            counterpart_email=counterpart, counterpart_name=counterpart_name,
                            last_message_at=p.sent_at)
        db.add(thread)
        db.flush()
    elif counterpart_name and not thread.counterpart_name and counterpart == thread.counterpart_email:
        thread.counterpart_name = counterpart_name

    msg = MailMessage(
        mailbox_id=mailbox.id, thread_id=thread.id, folder=folder, uid=uid,
        message_id=p.message_id, in_reply_to=p.in_reply_to,
        references_header=" ".join(p.references) or None, direction=direction,
        from_email=p.from_email, from_name=p.from_name, to_addrs=p.to, cc_addrs=p.cc, reply_to_addrs=p.reply_to,
        subject=p.subject, sent_at=p.sent_at or datetime.utcnow(), snippet=p.snippet,
        body_text=p.body_text, body_html=p.body_html, attachments=p.attachments,
        is_read=is_read or direction == "out", **extra,
    )
    db.add(msg)
    if direction == "in":
        # They wrote back: the conversation is live again, and any reminder
        # to chase them has been answered.
        thread.is_closed = False
        thread.follow_up_at = None
    refresh_thread(db, thread)
    return msg


# ── sync ───────────────────────────────────────────────────────────────────

def _sync_folder(db: Session, conn: MailboxConnection, mailbox: Mailbox, folder: str, direction: str | None) -> int:
    state = db.get(MailFolderState, (mailbox.id, folder))
    if state is None:
        state = MailFolderState(mailbox_id=mailbox.id, folder=folder, last_uid=0)
        db.add(state)
    uidvalidity = conn.select(folder, readonly=True)
    if state.uidvalidity is not None and uidvalidity is not None and state.uidvalidity != uidvalidity:
        # The server renumbered the folder: old UIDs mean nothing now. Keep
        # the messages (Message-ID still dedupes them) and read it again.
        db.query(MailMessage).filter(MailMessage.mailbox_id == mailbox.id, MailMessage.folder == folder) \
            .update({MailMessage.uid: None}, synchronize_session=False)
        state.last_uid = 0
    state.uidvalidity = uidvalidity

    uids = conn.search_uids(after_uid=state.last_uid or 0,
                            since=None if state.last_uid else mailbox.import_since)[:MAX_PER_FOLDER]
    imported = 0
    for i in range(0, len(uids), BATCH):
        for uid, flags, raw, idate in conn.fetch_messages(uids[i:i + BATCH]):
            try:
                parsed = parse_message(raw, fallback_date=idate)
            except Exception as exc:  # never let one bad message stop the mailbox
                logger.warning("mail: skipped unparseable message uid=%s in %s: %s", uid, folder, exc)
                continue
            if store_message(db, mailbox, parsed, folder=folder, uid=uid,
                             is_read="\\Seen" in flags, direction=direction) is not None:
                imported += 1
            state.last_uid = max(state.last_uid or 0, uid)
        db.commit()
    return imported


def _refresh_flags(db: Session, conn: MailboxConnection, mailbox: Mailbox) -> None:
    """Read in Outlook -> read here. Only recent inbox mail, to stay cheap."""
    recent = (db.query(MailMessage)
              .filter(MailMessage.mailbox_id == mailbox.id, MailMessage.folder == mailbox.inbox_folder,
                      MailMessage.uid.isnot(None),
                      MailMessage.sent_at >= datetime.utcnow() - FLAG_REFRESH_WINDOW)
              .all())
    if not recent:
        return
    conn.select(mailbox.inbox_folder, readonly=True)
    flags = conn.fetch_flags(min(m.uid for m in recent))
    touched = set()
    for m in recent:
        seen = "\\Seen" in flags.get(m.uid, set()) if m.uid in flags else m.is_read
        if seen != m.is_read:
            m.is_read = seen
            touched.add(m.thread_id)
    for thread_id in touched:
        refresh_thread(db, db.get(MailThread, thread_id))
    db.commit()


def sync_mailbox(db: Session, mailbox: Mailbox, now: datetime | None = None) -> dict:
    """One sync run for one mailbox. Never raises; the outcome is on the row."""
    now = now or datetime.utcnow()
    if mailbox.sync_started_at and now - mailbox.sync_started_at < LOCK_TTL:
        return {"skipped": "already syncing"}
    mailbox.sync_started_at = now
    db.commit()

    result = {"imported": 0}
    try:
        with open_connection(mailbox) as conn:
            if not mailbox.sent_folder:
                mailbox.sent_folder = conn.detect_sent_folder()
            result["imported"] += _sync_folder(db, conn, mailbox, mailbox.inbox_folder, None)
            if mailbox.sent_folder:
                result["imported"] += _sync_folder(db, conn, mailbox, mailbox.sent_folder, "out")
            _refresh_flags(db, conn, mailbox)
        mailbox.last_sync_error = None
        if result["imported"]:
            logger.event(ev.MAIL_SYNCED, "imported new mail", outcome=ev.OUTCOME_SUCCESS,
                         mailbox=mask_email(mailbox.email), imported=result["imported"])
    except (ImapError, PasswordUnreadable) as exc:
        db.rollback()
        mailbox = db.get(Mailbox, mailbox.id)
        mailbox.last_sync_error = str(exc)
        result["error"] = str(exc)
        logger.event(ev.MAIL_SYNC_FAILED, "could not read the mailbox", level=logging.WARNING,
                     outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_MAIL_LOGIN_FAILED if isinstance(exc, (ImapAuthError, PasswordUnreadable))
                     else ev.REASON_MAIL_SERVER_ERROR,
                     mailbox=mask_email(mailbox.email), error=str(exc))
    except Exception as exc:
        db.rollback()
        mailbox = db.get(Mailbox, mailbox.id)
        mailbox.last_sync_error = "Unexpected error while reading the mailbox: %s" % type(exc).__name__
        result["error"] = mailbox.last_sync_error
        logger.event(ev.MAIL_SYNC_FAILED, "mailbox sync raised", level=logging.ERROR, exc=exc,
                     outcome=ev.OUTCOME_FAILURE, reason=ev.REASON_UNEXPECTED,
                     mailbox=mask_email(mailbox.email))
    finally:
        mailbox.sync_started_at = None
        mailbox.last_sync_at = datetime.utcnow()
        db.commit()
    return result


def sync_all(db: Session) -> dict:
    out = {}
    for mailbox in db.query(Mailbox).filter(Mailbox.is_active.is_(True)).order_by(Mailbox.id).all():
        out[mailbox.email] = sync_mailbox(db, mailbox)
    return out
