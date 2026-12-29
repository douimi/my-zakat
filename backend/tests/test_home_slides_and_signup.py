"""Homepage additions: slides with Arabic words and a run of dates, the
sponsorship need still open, and the email sign-up with confirmation."""
from datetime import datetime, timedelta

import pytest

from models import EmailConsentLog, SlideshowSlide, Subscription
from routers import subscriptions as subs_router


# ── Slides ───────────────────────────────────────────────────────────────

def _slide(db, **kw):
    data = {"title": "Slide", "image_url": "https://example.org/a.jpg", "is_active": True, "display_order": 0}
    data.update(kw)
    slide = SlideshowSlide(**data)
    db.add(slide)
    db.commit()
    return slide


def test_the_public_list_keeps_only_slides_inside_their_dates(client, db_session):
    now = datetime.utcnow()
    _slide(db_session, title="Always")
    _slide(db_session, title="Running", starts_at=now - timedelta(days=1), ends_at=now + timedelta(days=1))
    _slide(db_session, title="Not yet", starts_at=now + timedelta(days=2))
    _slide(db_session, title="Over", ends_at=now - timedelta(hours=1))
    _slide(db_session, title="Switched off", is_active=False)

    public = [s["title"] for s in client.get("/api/slideshow/?active_only=true").json()]
    assert sorted(public) == ["Always", "Running"]

    # The admin list shows every slide, scheduled or past.
    assert len(client.get("/api/slideshow/?active_only=false").json()) == 5


def test_slides_carry_their_arabic_words(client, db_session, auth_headers):
    created = client.post("/api/slideshow/", headers=auth_headers, json={
        "title": "Winter in Gaza", "title_ar": "الشتاء في غزة",
        "description_ar": "بطانيات للأسر", "cta_text_ar": "تبرّع للحملة",
        "cta_url": "/projects/winter", "image_url": "https://example.org/w.jpg",
    })
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["title_ar"] == "الشتاء في غزة"
    assert body["cta_text_ar"] == "تبرّع للحملة"

    public = client.get("/api/slideshow/?active_only=true").json()
    assert public[0]["description_ar"] == "بطانيات للأسر"


def test_a_run_that_ends_before_it_starts_is_refused(client, db_session, auth_headers):
    bad = client.post("/api/slideshow/", headers=auth_headers, json={
        "title": "Backwards", "image_url": "https://example.org/b.jpg",
        "starts_at": "2027-02-10T00:00:00", "ends_at": "2027-02-01T00:00:00",
    })
    assert bad.status_code == 400

    slide = _slide(db_session, title="Edit me", starts_at=datetime(2027, 2, 1))
    bad_update = client.put(f"/api/slideshow/{slide.id}", headers=auth_headers, json={"ends_at": "2027-01-15T00:00:00"})
    assert bad_update.status_code == 400


def test_dates_with_an_offset_are_stored_as_utc(client, db_session, auth_headers):
    created = client.post("/api/slideshow/", headers=auth_headers, json={
        "title": "Eastern", "image_url": "https://example.org/e.jpg",
        "starts_at": "2027-01-15T00:00:00-05:00",
    })
    assert created.status_code == 200, created.text
    assert created.json()["starts_at"].startswith("2027-01-15T05:00:00")


# ── Sponsorship need ─────────────────────────────────────────────────────

def test_the_stats_say_what_the_waiting_profiles_still_need(client):
    stats = client.get("/api/sponsorship/stats").json()
    assert stats["family"]["remaining_monthly_cents"] == 0
    assert stats["orphan"]["remaining_monthly_cents"] == 0


# ── Email sign-up ────────────────────────────────────────────────────────

@pytest.fixture
def sent(monkeypatch):
    """Record confirmation emails instead of queueing them; reset the IP counter."""
    mails = []
    monkeypatch.setattr(subs_router, "_send_confirmation", lambda email, token, lang: mails.append((email, token, lang)))
    subs_router._recent_signups.clear()
    return mails


def test_signing_up_mails_a_link_and_waits_for_the_click(client, db_session, sent):
    res = client.post("/api/subscriptions/email-signup", json={"email": "Donor@Example.org", "source": "home", "lang": "ar"})
    assert res.status_code == 200
    assert res.json() == {"ok": True}

    row = db_session.query(Subscription).filter_by(email="donor@example.org").one()
    assert row.wants_email is False  # not on the list until confirmed
    assert row.email_source == "home"
    assert sent == [("donor@example.org", row.email_confirm_token, "ar")]

    confirm = client.post("/api/subscriptions/email-confirm", json={"token": row.email_confirm_token})
    assert confirm.status_code == 200
    db_session.expire_all()
    row = db_session.query(Subscription).filter_by(email="donor@example.org").one()
    assert row.wants_email is True
    assert row.email_confirmed_at is not None
    assert row.email_confirm_token is None
    consent = db_session.query(EmailConsentLog).filter_by(email="donor@example.org").one()
    assert consent.action == "opt_in"
    assert consent.source == "email_signup:home"


def test_a_used_or_unknown_link_is_refused(client, sent):
    res = client.post("/api/subscriptions/email-confirm", json={"token": "x" * 40})
    assert res.status_code == 404


def test_the_answer_does_not_reveal_who_is_subscribed(client, db_session, sent):
    db_session.add(Subscription(email="already@example.org", wants_email=True))
    db_session.commit()
    res = client.post("/api/subscriptions/email-signup", json={"email": "already@example.org"})
    assert res.json() == {"ok": True}
    assert sent == []  # nothing to confirm


def test_sending_the_form_again_does_not_flood_the_inbox(client, sent):
    for _ in range(3):
        client.post("/api/subscriptions/email-signup", json={"email": "twice@example.org"})
    assert len(sent) == 1


def test_one_address_cannot_sign_up_strangers_in_bulk(client, sent):
    codes = [
        client.post("/api/subscriptions/email-signup", json={"email": f"p{i}@example.org"}).status_code
        for i in range(subs_router.SIGNUPS_PER_IP_PER_HOUR + 1)
    ]
    assert codes[:-1] == [200] * subs_router.SIGNUPS_PER_IP_PER_HOUR
    assert codes[-1] == 429


def test_the_source_is_a_plain_word(client, sent):
    res = client.post("/api/subscriptions/email-signup", json={"email": "s@example.org", "source": "<script>"})
    assert res.status_code == 422
