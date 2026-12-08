"""Reviewing many media items at once (POST /api/media-library/bulk/review)."""
import itertools

from models import MediaAsset

_n = itertools.count(1)


def _asset(db, owner_id, status="submitted"):
    a = MediaAsset(owner_id=owner_id, object_key="workspaces/%d/bulk-%d.jpg" % (owner_id, next(_n)),
                   filename="a.jpg", media_type="image", content_type="image/jpeg",
                   size_bytes=5, search_text="a.jpg", status=status)
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


def _bulk(client, headers, ids, decision, note=None):
    return client.post("/api/media-library/bulk/review", headers=headers,
                       json={"ids": ids, "decision": decision, "note": note})


def test_publishing_many_at_once(client, auth_headers, db_session, field_staff_user):
    items = [_asset(db_session, field_staff_user.id) for _ in range(3)]
    r = _bulk(client, auth_headers, [a.id for a in items], "approve")
    assert r.status_code == 200, r.text
    assert sorted(r.json()["done"]) == sorted(a.id for a in items)
    for a in items:
        db_session.refresh(a)
        assert a.status == "public"


def test_items_that_cannot_take_the_decision_are_skipped_not_fatal(
        client, auth_headers, db_session, field_staff_user):
    waiting = _asset(db_session, field_staff_user.id)
    already = _asset(db_session, field_staff_user.id, status="public")
    r = _bulk(client, auth_headers, [waiting.id, already.id, 999999], "approve")
    body = r.json()
    assert body["done"] == [waiting.id]
    assert {s["id"] for s in body["skipped"]} == {already.id, 999999}


def test_rejecting_many_needs_one_reason_and_records_it(
        client, auth_headers, db_session, field_staff_user):
    items = [_asset(db_session, field_staff_user.id) for _ in range(2)]
    assert _bulk(client, auth_headers, [a.id for a in items], "reject").status_code == 422
    r = _bulk(client, auth_headers, [a.id for a in items], "reject", note="Blurry")
    assert len(r.json()["done"]) == 2
    for a in items:
        db_session.refresh(a)
        assert (a.status, a.review_note) == ("private", "Blurry")


def test_field_staff_cannot_publish(client, field_staff_headers, db_session, field_staff_user):
    a = _asset(db_session, field_staff_user.id)
    assert _bulk(client, field_staff_headers, [a.id], "approve").status_code == 403
    db_session.refresh(a)
    assert a.status == "submitted"
