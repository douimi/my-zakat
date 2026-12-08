"""A completed fundraising project's public page shows its field media.

The field dossiers carrying a project out are linked to it by an admin; their
published media appear on the project's page once it is completed.
"""
import itertools

from models import FundraisingProject, MediaAsset, ProjectProposal

_n = itertools.count(1)


def _project(db, status="active", slug=None):
    p = FundraisingProject(title="Well", slug=slug or "well-%d" % next(_n), short_description="s",
                           goal_cents=10000, status=status)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _dossier(db, status="completed"):
    d = ProjectProposal(email="team%d@example.com" % next(_n), full_name="Team", status=status)
    db.add(d)
    db.commit()
    db.refresh(d)
    return d


def _media(db, dossier, status="public", media_type="image"):
    a = MediaAsset(object_key="workspaces/1/pm-%d.jpg" % next(_n), filename="secret-name.jpg",
                   media_type=media_type, content_type="image/jpeg", size_bytes=5,
                   search_text="", status=status, project_id=dossier.id, title="Water flowing")
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


def _link(client, headers, project, ids):
    return client.put("/api/fundraising-projects/%d" % project.id, headers=headers,
                      json={"proposal_ids": ids})


def test_admin_links_dossiers_to_a_project(client, auth_headers, db_session):
    p = _project(db_session)
    d1, d2 = _dossier(db_session), _dossier(db_session)
    r = _link(client, auth_headers, p, [d1.id, d2.id])
    assert r.status_code == 200, r.text
    assert r.json()["proposal_ids"] == sorted([d1.id, d2.id])
    r = _link(client, auth_headers, p, [d2.id])
    assert r.json()["proposal_ids"] == [d2.id]
    db_session.refresh(d1)
    assert d1.fundraising_project_id is None


def test_only_approved_dossiers_can_be_linked(client, auth_headers, db_session):
    p = _project(db_session)
    pending = _dossier(db_session, status="submitted")
    assert _link(client, auth_headers, p, [pending.id]).status_code == 400


def test_the_options_list_offers_approved_dossiers(client, auth_headers, db_session):
    d = _dossier(db_session, status="funded")
    _dossier(db_session, status="rejected")
    ids = [o["id"] for o in client.get("/api/fundraising-projects/admin/proposal-options",
                                       headers=auth_headers).json()]
    assert d.id in ids
    assert all(o["status"] != "rejected" for o in client.get(
        "/api/fundraising-projects/admin/proposal-options", headers=auth_headers).json())


def test_a_completed_project_shows_only_published_media(client, auth_headers, db_session):
    p = _project(db_session, status="completed")
    d = _dossier(db_session)
    _link(client, auth_headers, p, [d.id])
    shown = _media(db_session, d)
    _media(db_session, d, status="submitted")
    _media(db_session, d, status="private")

    body = client.get("/api/fundraising-projects/by-slug/%s/media" % p.slug).json()
    assert body["completed"] is True
    assert [i["id"] for i in body["items"]] == [shown.id]
    item = body["items"][0]
    assert item["url"] == "/api/media-library/%d/file" % shown.id
    assert "filename" not in item and "owner_id" not in item
    assert client.get("/api/fundraising-projects/by-slug/%s" % p.slug).json()["has_field_media"] is True


def test_media_stays_hidden_until_the_project_is_completed(client, auth_headers, db_session):
    p = _project(db_session, status="active")
    d = _dossier(db_session)
    _link(client, auth_headers, p, [d.id])
    _media(db_session, d)
    body = client.get("/api/fundraising-projects/by-slug/%s/media" % p.slug).json()
    assert body == {"completed": False, "items": []}


def test_a_past_inactive_project_page_still_opens(client, db_session):
    p = _project(db_session, status="completed")
    p.is_active = False
    db_session.commit()
    assert client.get("/api/fundraising-projects/by-slug/%s" % p.slug).status_code == 200
