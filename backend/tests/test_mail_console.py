"""The mail console: reading mailboxes, grouping conversations, replying.

Network Solutions is replaced by FakeServer, an in-memory IMAP mailbox that
speaks the same small interface as mail_console.imap.MailboxConnection, and
Resend by a recorder. Everything between them is the real code.
"""
from datetime import date, datetime, timedelta
from email.message import EmailMessage
from email.utils import format_datetime

import pytest

from mail_console import crypto, imap, parse
from mail_console import send as mail_send
from mail_console import sync as mail_sync
from models import EmailEvent, EmailOutbox, Mailbox, MailMessage, MailThread

ORG = "info@myzakat.org"


# ── a fake mail server ─────────────────────────────────────────────────────

class FakeServer:
    def __init__(self):
        self.folders = {"INBOX": {"uidvalidity": 1, "next": 1, "msgs": {}},
                        "Sent Items": {"uidvalidity": 1, "next": 1, "msgs": {}}}
        self.password = "right"
        self.seen_calls = []
        self.fail_append = False

    def deliver(self, folder, raw, seen=False):
        f = self.folders[folder]
        uid = f["next"]
        f["next"] += 1
        f["msgs"][uid] = ({"\\Seen"} if seen else set(), raw)
        return uid

    def connection(self, password=None):
        return FakeConnection(self, password or self.password)


class FakeConnection:
    def __init__(self, server, password):
        self.server, self.password, self.folder = server, password, None

    def __enter__(self):
        if self.password != self.server.password:
            raise imap.ImapAuthError("The mail server refused the username or password.")
        return self

    def __exit__(self, *a):
        pass

    def list_folders(self):
        return [({"\\hasnochildren"}, "INBOX"), ({"\\hasnochildren", "\\sent"}, "Sent Items")]

    def detect_sent_folder(self):
        return imap.pick_sent_folder(self.list_folders())

    def select(self, folder, readonly=True):
        self.folder = folder
        return self.server.folders[folder]["uidvalidity"]

    def search_uids(self, after_uid=0, since=None):
        return sorted(u for u in self.server.folders[self.folder]["msgs"] if u > after_uid)

    def fetch_messages(self, uids):
        msgs = self.server.folders[self.folder]["msgs"]
        return [(u, set(msgs[u][0]), msgs[u][1], None) for u in uids if u in msgs]

    def fetch_flags(self, from_uid):
        return {u: set(f) for u, (f, _) in self.server.folders[self.folder]["msgs"].items() if u >= from_uid}

    def fetch_raw(self, folder, uid):
        got = self.server.folders[folder]["msgs"].get(uid)
        return got[1] if got else None

    def mark_seen(self, folder, uids):
        self.server.seen_calls.append((folder, list(uids)))
        for u in uids:
            self.server.folders[folder]["msgs"][u][0].add("\\Seen")

    def append(self, folder, raw, seen=True):
        if self.server.fail_append:
            raise imap.ImapError("APPEND failed")
        return self.server.deliver(folder, raw, seen=seen)


def mail(frm, to, subject, body="Hello", msgid=None, in_reply_to=None, references=None,
         when=None, html=None, attachment=None, cc=None, reply_to=None):
    m = EmailMessage()
    m["From"] = frm
    m["To"] = to
    if cc:
        m["Cc"] = cc
    if reply_to:
        m["Reply-To"] = reply_to
    m["Subject"] = subject
    m["Date"] = format_datetime(when or datetime(2026, 11, 20, 10, 0).astimezone())
    m["Message-ID"] = msgid or "<%s@example.com>" % abs(hash((frm, subject, body, str(when))))
    if in_reply_to:
        m["In-Reply-To"] = in_reply_to
    if references:
        m["References"] = references
    m.set_content(body)
    if html:
        m.add_alternative(html, subtype="html")
    if attachment:
        name, data = attachment
        m.add_attachment(data, maintype="application", subtype="pdf", filename=name)
    return bytes(m)


@pytest.fixture
def server(monkeypatch):
    s = FakeServer()
    monkeypatch.setattr(mail_sync, "open_connection",
                        lambda mb: s.connection(crypto.decrypt_password(mb.imap_password_enc)))
    monkeypatch.setattr(mail_send, "open_connection",
                        lambda mb: s.connection(crypto.decrypt_password(mb.imap_password_enc)))
    import routers.mail as mail_router
    monkeypatch.setattr(mail_router, "open_connection",
                        lambda mb: s.connection(crypto.decrypt_password(mb.imap_password_enc)))
    monkeypatch.setattr(mail_router, "MailboxConnection",
                        lambda host, port, user, password, timeout=20: s.connection(password))
    monkeypatch.setattr(mail_router, "SessionLocal", lambda: _shared_session["db"])
    return s


_shared_session = {}


@pytest.fixture
def mailbox(db_session, server):
    _shared_session["db"] = _NoClose(db_session)
    mb = Mailbox(email=ORG, display_name="MyZakat", imap_host="h", imap_port=993, imap_username=ORG,
                 imap_password_enc=crypto.encrypt_password("right"), inbox_folder="INBOX",
                 import_since=date(2026, 1, 1), is_active=True)
    db_session.add(mb)
    db_session.commit()
    return mb


class _NoClose:
    """Background tasks open their own session; in tests they share ours."""
    def __init__(self, db):
        self._db = db

    def close(self):
        pass

    def __getattr__(self, name):
        return getattr(self._db, name)


@pytest.fixture
def resend(monkeypatch):
    from marketing import resend_client
    sent = []

    def fake_send(**kw):
        sent.append(kw)
        return "re_%d" % len(sent)

    monkeypatch.setattr(resend_client, "send_email", fake_send)
    monkeypatch.setattr(resend_client, "fetch_message_id", lambda pid: "<%s@resend.dev>" % pid)
    return sent


def threads(db):
    return db.query(MailThread).order_by(MailThread.id).all()


# ── parsing and IMAP plumbing ──────────────────────────────────────────────

def test_a_message_is_parsed_into_what_the_console_shows():
    raw = mail("=?utf-8?q?Fatima_Z=C3=A9nati?= <fatima@example.com>", ORG, "Re: Zakat question",
               body="Text body", html="<p>HTML <b>body</b></p>", attachment=("receipt.pdf", b"%PDF-1"),
               reply_to="Fatima <f.private@example.com>", cc="Omar <omar@example.com>")
    p = parse.parse_message(raw)
    assert p.from_email == "fatima@example.com" and p.from_name == "Fatima Zénati"
    assert p.to == [{"name": None, "email": ORG}]
    assert p.cc == [{"name": "Omar", "email": "omar@example.com"}]
    assert p.reply_to == [{"name": "Fatima", "email": "f.private@example.com"}]
    assert "<b>body</b>" in p.body_html and p.body_text.strip() == "Text body"
    assert p.attachments == [{"index": 0, "filename": "receipt.pdf", "content_type": "application/pdf", "size": 6}]
    assert parse.extract_attachment(raw, 0) == ("receipt.pdf", "application/pdf", b"%PDF-1")
    assert parse.subject_key("RE: Fwd: TR:  Zakat   question") == "zakat question"


def test_an_html_only_message_still_gets_a_text_version_and_snippet():
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = "a@example.com", ORG, "Newsletter"
    m.set_content("<html><head><style>p{}</style></head><body><p>Salam&nbsp;all</p><p>Second</p></body></html>",
                  subtype="html")
    p = parse.parse_message(bytes(m))
    assert p.body_text.startswith("Salam") and "Second" in p.body_text and "p{}" not in p.body_text
    assert p.snippet.startswith("Salam")


def test_list_lines_and_the_sent_folder_are_understood():
    assert imap.parse_list_line(b'(\\HasNoChildren \\Sent) "/" "Sent Items"') == ({"\\hasnochildren", "\\sent"}, "Sent Items")
    assert imap.parse_list_line(b'(\\HasNoChildren) "." INBOX.Sent') == ({"\\hasnochildren"}, "INBOX.Sent")
    assert imap.pick_sent_folder([(set(), "INBOX"), (set(), "INBOX.Sent")]) == "INBOX.Sent"
    assert imap.pick_sent_folder([(set(), "INBOX"), ({"\\sent"}, "Envoyés")]) == "Envoyés"
    assert imap.imap_date(date(2026, 8, 3)) == "03-Aug-2026"
    assert imap.quote_folder('Sent "x"') == '"Sent \\"x\\""'


def test_a_fetch_response_with_flags_after_the_literal_is_understood():
    data = [(b'1 (UID 42 BODY[] {5}', b"hello"), b' FLAGS (\\Seen))',
            (b'2 (UID 43 FLAGS () BODY[] {3}', b"bye"), b')']
    got = imap.parse_fetch(data)
    assert [(u, f, r) for u, f, r, _ in got] == [(42, {"\\Seen"}, b"hello"), (43, set(), b"bye")]


def test_a_mailbox_password_is_encrypted_and_survives_the_round_trip():
    token = crypto.encrypt_password("s3cret")
    assert "s3cret" not in token and crypto.decrypt_password(token) == "s3cret"
    with pytest.raises(crypto.PasswordUnreadable):
        crypto.decrypt_password("not-a-token")


# ── sync and conversations ─────────────────────────────────────────────────

def test_inbox_and_sent_are_imported_and_grouped_into_one_conversation(db_session, mailbox, server):
    server.deliver("INBOX", mail("Aisha <aisha@example.com>", ORG, "Zakat on gold", msgid="<q1@ex>"))
    server.deliver("Sent Items", mail(ORG, "aisha@example.com", "Re: Zakat on gold", msgid="<a1@mz>",
                                      in_reply_to="<q1@ex>", references="<q1@ex>",
                                      when=datetime(2026, 11, 20, 12, 0).astimezone()))
    server.deliver("INBOX", mail("Aisha <aisha@example.com>", ORG, "Re: Zakat on gold", msgid="<q2@ex>",
                                 in_reply_to="<a1@mz>", references="<q1@ex> <a1@mz>",
                                 when=datetime(2026, 11, 20, 14, 0).astimezone()))

    assert mail_sync.sync_mailbox(db_session, mailbox)["imported"] == 3
    [t] = threads(db_session)
    assert t.message_count == 3 and t.counterpart_email == "aisha@example.com"
    assert t.counterpart_name == "Aisha" and t.last_direction == "in" and t.unread_count == 2
    assert mailbox.sent_folder == "Sent Items" and mailbox.last_sync_error is None

    # A second run imports nothing new.
    assert mail_sync.sync_mailbox(db_session, mailbox)["imported"] == 0


def test_a_new_message_with_a_reused_subject_starts_its_own_conversation(db_session, mailbox, server):
    server.deliver("INBOX", mail("a@example.com", ORG, "Donation", msgid="<1@x>"))
    server.deliver("INBOX", mail("a@example.com", ORG, "Donation", msgid="<2@x>",
                                 when=datetime(2026, 11, 21, 9, 0).astimezone()))
    server.deliver("INBOX", mail("a@example.com", ORG, "RE: Donation", msgid="<3@x>",
                                 when=datetime(2026, 11, 21, 10, 0).astimezone()))
    mail_sync.sync_mailbox(db_session, mailbox)
    counts = [t.message_count for t in threads(db_session)]
    assert counts == [1, 2]  # the Re: without headers joins the latest same-subject thread


def test_reading_in_outlook_clears_unread_here(db_session, mailbox, server):
    uid = server.deliver("INBOX", mail("a@example.com", ORG, "Hi", when=datetime.utcnow()))
    mail_sync.sync_mailbox(db_session, mailbox)
    assert threads(db_session)[0].unread_count == 1
    server.folders["INBOX"]["msgs"][uid][0].add("\\Seen")
    mail_sync.sync_mailbox(db_session, mailbox)
    assert threads(db_session)[0].unread_count == 0


def test_a_renumbered_folder_is_read_again_without_duplicates(db_session, mailbox, server):
    server.deliver("INBOX", mail("a@example.com", ORG, "Hi", msgid="<only@x>"))
    mail_sync.sync_mailbox(db_session, mailbox)
    server.folders["INBOX"]["uidvalidity"] = 99
    mail_sync.sync_mailbox(db_session, mailbox)
    assert db_session.query(MailMessage).count() == 1


def test_a_refused_password_is_shown_on_the_mailbox_not_raised(db_session, mailbox, server):
    server.password = "changed"
    result = mail_sync.sync_mailbox(db_session, mailbox)
    assert "refused" in result["error"]
    db_session.refresh(mailbox)
    assert "refused" in mailbox.last_sync_error and mailbox.sync_started_at is None


def test_an_unparseable_message_does_not_stop_the_mailbox(db_session, mailbox, server, monkeypatch):
    server.deliver("INBOX", b"broken")
    server.deliver("INBOX", mail("a@example.com", ORG, "Fine"))
    real = mail_sync.parse_message

    def flaky(raw, fallback_date=None):
        if raw == b"broken":
            raise ValueError("bad")
        return real(raw, fallback_date)

    monkeypatch.setattr(mail_sync, "parse_message", flaky)
    assert mail_sync.sync_mailbox(db_session, mailbox)["imported"] == 1


def test_their_answer_reopens_a_done_conversation_and_clears_the_reminder(db_session, mailbox, server):
    server.deliver("Sent Items", mail(ORG, "b@example.com", "Partnership", msgid="<p1@mz>"))
    mail_sync.sync_mailbox(db_session, mailbox)
    t = threads(db_session)[0]
    t.is_closed, t.follow_up_at = True, datetime.utcnow() + timedelta(days=3)
    db_session.commit()
    server.deliver("INBOX", mail("b@example.com", ORG, "Re: Partnership", msgid="<p2@x>", in_reply_to="<p1@mz>",
                                 when=datetime(2026, 11, 21, 9, 0).astimezone()))
    mail_sync.sync_mailbox(db_session, mailbox)
    db_session.refresh(t)
    assert t.is_closed is False and t.follow_up_at is None and t.last_direction == "in"


# ── API: mailboxes and conversations ───────────────────────────────────────

def test_staff_connect_a_mailbox_and_the_password_never_comes_back(client, db_session, auth_headers, server):
    _shared_session["db"] = _NoClose(db_session)
    bad = client.post("/api/mail/mailboxes", headers=auth_headers,
                      json={"email": "nhdieb@myzakat.org", "password": "wrong"})
    assert bad.status_code == 400 and "IMAP access" in bad.json()["detail"]

    r = client.post("/api/mail/mailboxes", headers=auth_headers,
                    json={"email": "NHDIEB@myzakat.org", "password": "right", "display_name": "Naser Hdieb"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["email"] == "nhdieb@myzakat.org" and body["sent_folder"] == "Sent Items"
    assert body["imap_host"] == imap.DEFAULT_IMAP_HOST
    assert "password" not in str(body).lower().replace("imap_password", "")
    stored = db_session.query(Mailbox).one()
    assert "right" not in stored.imap_password_enc

    again = client.post("/api/mail/mailboxes", headers=auth_headers,
                        json={"email": "nhdieb@myzakat.org", "password": "right"})
    assert again.status_code == 409


def test_the_list_filters_by_state_search_and_date(client, db_session, auth_headers, mailbox, server):
    server.deliver("INBOX", mail("Zayd <zayd@example.com>", ORG, "Orphan sponsorship", body="about Gaza",
                                 when=datetime(2026, 11, 1, 9).astimezone()))
    server.deliver("Sent Items", mail(ORG, "hana@example.com", "Receipt", when=datetime(2026, 11, 10, 9).astimezone()))
    server.deliver("INBOX", mail("news@example.com", ORG, "Weekly news", when=datetime(2026, 11, 15, 9).astimezone()))
    mail_sync.sync_mailbox(db_session, mailbox)

    def get(**params):
        r = client.get("/api/mail/threads", headers=auth_headers, params=params)
        assert r.status_code == 200, r.text
        return r.json()

    body = get(view="needs_reply")
    assert [t["counterpart_email"] for t in body["items"]] == ["news@example.com", "zayd@example.com"]
    assert body["counts"]["needs_reply"] == 2 and body["counts"]["awaiting"] == 1 and body["counts"]["unread"] == 2
    assert [t["subject"] for t in get(view="awaiting")["items"]] == ["Receipt"]
    assert [t["subject"] for t in get(view="all", q="gaza")["items"]] == ["Orphan sponsorship"]
    assert [t["subject"] for t in get(view="all", q="ZAYD")["items"]] == ["Orphan sponsorship"]
    assert [t["subject"] for t in get(view="all", date_from="2026-11-05", date_to="2026-11-12")["items"]] == ["Receipt"]

    news = get(view="needs_reply")["items"][0]
    client.patch("/api/mail/threads/%d" % news["id"], headers=auth_headers, json={"is_closed": True})
    assert get(view="needs_reply")["counts"]["closed"] == 1

    assert client.get("/api/mail/threads", params={"view": "all"}).status_code in (401, 403)


def test_opening_a_conversation_marks_it_read_here_and_on_the_server(client, db_session, auth_headers, mailbox, server):
    uid = server.deliver("INBOX", mail("a@example.com", ORG, "Hi", when=datetime.utcnow()))
    mail_sync.sync_mailbox(db_session, mailbox)
    t = threads(db_session)[0]

    detail = client.get("/api/mail/threads/%d" % t.id, headers=auth_headers).json()
    assert detail["messages"][0]["is_read"] is False and detail["mailbox"]["email"] == ORG
    r = client.post("/api/mail/threads/%d/read" % t.id, headers=auth_headers)
    assert r.json()["unread_count"] == 0
    assert server.seen_calls == [("INBOX", [uid])]


def test_a_follow_up_date_moves_the_conversation_to_follow_ups_when_due(client, db_session, auth_headers, mailbox, server):
    server.deliver("Sent Items", mail(ORG, "b@example.com", "Proposal"))
    mail_sync.sync_mailbox(db_session, mailbox)
    t = threads(db_session)[0]
    past = (datetime.utcnow() - timedelta(hours=1)).isoformat() + "Z"
    r = client.patch("/api/mail/threads/%d" % t.id, headers=auth_headers, json={"follow_up_at": past})
    assert r.json()["state"] == "follow_up"
    listing = client.get("/api/mail/threads", headers=auth_headers, params={"view": "follow_up"}).json()
    assert [x["id"] for x in listing["items"]] == [t.id]


def test_an_attachment_is_fetched_from_the_server(client, db_session, auth_headers, mailbox, server):
    server.deliver("INBOX", mail("a@example.com", ORG, "Docs", attachment=("id card.pdf", b"%PDF-xyz")))
    mail_sync.sync_mailbox(db_session, mailbox)
    m = db_session.query(MailMessage).one()
    r = client.get("/api/mail/messages/%d/attachments/0" % m.id, headers=auth_headers)
    assert r.status_code == 200 and r.content == b"%PDF-xyz"
    assert "id%20card.pdf" in r.headers["content-disposition"]


# ── sending ────────────────────────────────────────────────────────────────

def _inbound(db_session, mailbox, server, **kw):
    server.deliver("INBOX", mail("Aisha <aisha@example.com>", ORG, "Zakat on gold", msgid="<q1@ex>",
                                 cc="Omar <omar@example.com>", **kw))
    mail_sync.sync_mailbox(db_session, mailbox)
    return db_session.query(MailMessage).filter(MailMessage.message_id == "<q1@ex>").one()


def test_a_reply_goes_out_through_resend_threads_and_lands_in_sent(client, db_session, auth_headers,
                                                                    mailbox, server, resend):
    src = _inbound(db_session, mailbox, server)
    mailbox.signature = "Naser Hdieb\nZakat Distribution Foundation"
    db_session.commit()

    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "reply_all", "source_message_id": src.id,
        "to": "aisha@example.com", "cc": "omar@example.com", "bcc": "archive@myzakat.org",
        "body": "Wa alaikum assalam,\n\nYes, gold is zakatable.", "follow_up_days": "3"})
    assert r.status_code == 201, r.text
    assert r.json()["copied_to_sent"] is True

    [call] = resend
    assert call["from_email"] == ORG and call["reply_to"] == ORG and call["from_name"] == "MyZakat"
    assert call["to_email"] == "aisha@example.com" and call["cc"] == ["omar@example.com"]
    assert call["bcc"] == ["archive@myzakat.org"] and call["subject"] == "Re: Zakat on gold"
    assert call["headers"] == {"In-Reply-To": "<q1@ex>", "References": "<q1@ex>"}
    assert "Yes, gold is zakatable." in call["body_html"] and "Naser Hdieb" in call["body_text"]
    assert "> Hello" in call["body_text"]  # the original is quoted

    outbox = db_session.query(EmailOutbox).one()
    assert outbox.category == "console" and outbox.provider_message_id == "re_1"
    [sent_uid] = list(server.folders["Sent Items"]["msgs"])
    copy = server.folders["Sent Items"]["msgs"][sent_uid][1]
    assert b"Message-ID: <re_1@resend.dev>" in copy and b"Bcc: archive@myzakat.org" in copy

    t = db_session.get(MailThread, src.thread_id)
    db_session.refresh(t)
    assert t.message_count == 2 and t.last_direction == "out" and t.follow_up_at is not None

    # Reading the Sent copy back does not duplicate it...
    mail_sync.sync_mailbox(db_session, mailbox)
    assert db_session.query(MailMessage).count() == 2
    # ...and her answer to it joins the same conversation.
    server.deliver("INBOX", mail("aisha@example.com", ORG, "Re: Zakat on gold", msgid="<q3@ex>",
                                 in_reply_to="<re_1@resend.dev>", when=datetime(2026, 11, 22, 9).astimezone()))
    mail_sync.sync_mailbox(db_session, mailbox)
    db_session.refresh(t)
    assert t.message_count == 3 and t.last_direction == "in" and t.follow_up_at is None


def test_a_forward_carries_the_original_attachments_into_a_new_conversation(client, db_session, auth_headers,
                                                                            mailbox, server, resend):
    src = _inbound(db_session, mailbox, server, attachment=("invoice.pdf", b"%PDF-inv"))
    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "forward", "source_message_id": src.id,
        "to": "accounting@example.com", "body": "FYI"},
        files=[("files", ("note.txt", b"extra", "text/plain"))])
    assert r.status_code == 201, r.text
    [call] = resend
    assert call["subject"] == "Fwd: Zakat on gold" and "headers" not in call or not call["headers"]
    assert sorted(a["filename"] for a in call["attachments"]) == ["invoice.pdf", "note.txt"]
    assert "Forwarded message" in call["body_text"]
    assert r.json()["thread_id"] != src.thread_id


def test_nothing_is_recorded_when_resend_refuses(client, db_session, auth_headers, mailbox, server, monkeypatch):
    from marketing import resend_client

    def boom(**kw):
        raise resend_client.ResendDeliveryError("domain not verified")

    monkeypatch.setattr(resend_client, "send_email", boom)
    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "new", "to": "x@example.com", "subject": "Hi", "body": "Hello"})
    assert r.status_code == 400 and "domain not verified" in r.json()["detail"]
    assert db_session.query(MailMessage).count() == 0 and db_session.query(EmailOutbox).count() == 0


def test_a_message_sent_but_not_copied_to_sent_is_still_kept(client, db_session, auth_headers, mailbox, server, resend):
    server.fail_append = True
    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "new", "to": "x@example.com", "subject": "Hi", "body": "Hello"})
    assert r.status_code == 201 and r.json()["copied_to_sent"] is False
    t = db_session.get(MailThread, r.json()["thread_id"])
    assert t.subject == "Hi" and t.last_direction == "out"


def test_sending_needs_a_recipient_and_a_message(client, db_session, auth_headers, mailbox, server, resend):
    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "new", "to": "not an address", "body": "x"})
    assert r.status_code == 400 and "recipient" in r.json()["detail"]
    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "new", "to": "x@example.com", "body": "  "})
    assert r.status_code == 400 and resend == []


def test_the_conversation_shows_whether_resend_delivered_or_bounced(client, db_session, auth_headers,
                                                                    mailbox, server, resend):
    r = client.post("/api/mail/send", headers=auth_headers, data={
        "mailbox_id": mailbox.id, "mode": "new", "to": "x@example.com", "subject": "Hi", "body": "Hello"})
    tid = r.json()["thread_id"]
    outbox = db_session.query(EmailOutbox).one()
    msg = client.get("/api/mail/threads/%d" % tid, headers=auth_headers).json()["messages"][0]
    assert msg["delivery"]["status"] == "accepted" and msg["sent_by"]

    db_session.add(EmailEvent(outbox_id=outbox.id, recipient_email="x@example.com", event_type="delivered",
                              event_metadata={}))
    db_session.commit()
    msg = client.get("/api/mail/threads/%d" % tid, headers=auth_headers).json()["messages"][0]
    assert msg["delivery"]["status"] == "delivered"
