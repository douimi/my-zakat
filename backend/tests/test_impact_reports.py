"""Impact reports: written in the admin, shown with the project once published.

Model rules (one target, one report per target), the admin endpoints and their
roles for each kind of project, and the public side: a draft never appears, a
published report is in the list (headline) and on the project page (all of it),
both languages included.
"""
import itertools
from datetime import date, datetime, timedelta

import pytest
from sqlalchemy.exc import IntegrityError

import impact_report_service as service
from models import FundraisingProject, ImpactReport, ProjectProposal, ProposalAgreement

_n = itertools.count(1)


def _dossier(db, status="completed"):
    d = ProjectProposal(email="ir%d@example.com" % next(_n), full_name="Private Applicant",
                        status=status, reviewed_at=datetime.utcnow() - timedelta(days=1))
    db.add(d)
    db.flush()
    db.add(ProposalAgreement(
        proposal_id=d.id, project_title="Food parcels, Khan Younis", location="Khan Younis",
        field_representative="Rep", approved_funding_usd=4500.0, target_count=48,
        target_label="families", distribution_per_beneficiary="x", total_planned_distribution="y"))
    db.commit()
    db.refresh(d)
    return d


def _appeal(db, is_active=True, status="active"):
    n = next(_n)
    p = FundraisingProject(title="Appeal %d" % n, slug="ir-appeal-%d" % n, short_description="s",
                           goal_cents=100000, status=status, is_active=is_active)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


FULL = {
    "title": "48 families received food parcels",
    "title_ar": "وصلت السلال الغذائية إلى 48 أسرة",
    "summary": "Every family on the list received a parcel in the first week of December.",
    "summary_ar": "تسلّمت كل أسرة في القائمة سلّتها في الأسبوع الأول من ديسمبر.",
    "body": "First paragraph.\r\n\r\n\r\n\r\nSecond paragraph.   \n\nThird <b>paragraph</b>.",
    "body_ar": "الفقرة الأولى.\n\nالفقرة الثانية.",
    "people_reached": 48,
    "people_unit": "families",
    "amount_spent": 4320.5,
    "delivered_on": "2026-12-05",
    "location": "Khan Younis",
}


def _url(kind, pid, tail=""):
    base = "/api/project-proposals" if kind == "partner" else "/api/fundraising-projects"
    return "%s/%d/impact-report%s" % (base, pid, tail)


def _items(client):
    return {i["key"]: i for i in client.get("/api/field-projects").json()["items"]}


# ── Model ────────────────────────────────────────────────────────────

def test_a_report_needs_exactly_one_target(db_session):
    d, a = _dossier(db_session), _appeal(db_session)
    db_session.add(ImpactReport(title="Neither", status="draft"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
    db_session.add(ImpactReport(title="Both", status="draft", project_id=d.id, fundraising_project_id=a.id))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_one_report_per_target(db_session):
    d = _dossier(db_session)
    db_session.add(ImpactReport(title="One", status="draft", project_id=d.id))
    db_session.commit()
    db_session.add(ImpactReport(title="Two", status="draft", project_id=d.id))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_status_is_draft_or_published(db_session):
    d = _dossier(db_session)
    db_session.add(ImpactReport(title="x", status="archived", project_id=d.id))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_the_body_is_kept_as_plain_text_with_tidy_paragraphs():
    assert service.clean_text(FULL["body"], multiline=True) == \
        "First paragraph.\n\nSecond paragraph.\n\nThird <b>paragraph</b>."
    assert service.clean_text("  a\nb\x00  ", multiline=False) == "a b"
    assert service.clean_text("   ", multiline=True) is None
    assert service.paragraphs("a\n\n b \n\n\n") == ["a", "b"]


# ── Admin: partner projects (admin or manager) ───────────────────────

def test_partner_report_lifecycle(client, auth_headers, db_session):
    d = _dossier(db_session)
    r = client.get(_url("partner", d.id), headers=auth_headers)
    assert r.status_code == 200 and r.json() == {"exists": False, "report": None}

    r = client.put(_url("partner", d.id), json=FULL, headers=auth_headers)
    assert r.status_code == 200, r.text
    report = r.json()["report"]
    assert report["status"] == "draft" and report["published_at"] is None
    assert report["amount_spent_cents"] == 432050 and report["amount_spent_usd"] == 4320.5
    assert report["delivered_on"] == "2026-12-05"
    assert report["body"] == "First paragraph.\n\nSecond paragraph.\n\nThird <b>paragraph</b>."
    assert report["title_ar"] == FULL["title_ar"] and report["created_by"] is not None

    # A partial update leaves the rest alone; an explicit null clears.
    r = client.put(_url("partner", d.id), json={"location": None, "people_reached": 50}, headers=auth_headers)
    report = r.json()["report"]
    assert report["location"] is None and report["people_reached"] == 50
    assert report["summary"] == FULL["summary"]
    assert db_session.query(ImpactReport).count() == 1

    r = client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    assert r.status_code == 200
    first = r.json()["report"]["published_at"]
    assert r.json()["report"]["status"] == "published" and first

    r = client.post(_url("partner", d.id, "/unpublish"), headers=auth_headers)
    assert r.json()["report"]["status"] == "draft"
    r = client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    assert r.json()["report"]["published_at"] == first  # the first publication date stays

    r = client.delete(_url("partner", d.id), headers=auth_headers)
    assert r.status_code == 200
    assert client.get(_url("partner", d.id), headers=auth_headers).json()["exists"] is False


def test_a_manager_can_write_a_partner_projects_report(client, manager_headers, db_session):
    d = _dossier(db_session)
    r = client.put(_url("partner", d.id), json={"title": "Done", "summary": "It went well."},
                   headers=manager_headers)
    assert r.status_code == 200
    assert client.post(_url("partner", d.id, "/publish"), headers=manager_headers).status_code == 200


@pytest.mark.parametrize("who", ["field_staff_headers", "donor_headers", None])
def test_others_cannot_touch_a_partner_projects_report(client, db_session, request, who):
    d = _dossier(db_session)
    headers = request.getfixturevalue(who) if who else {}
    assert client.get(_url("partner", d.id), headers=headers).status_code in (401, 403)
    assert client.put(_url("partner", d.id), json={"title": "x"}, headers=headers).status_code in (401, 403)


def test_validation(client, auth_headers, db_session):
    d = _dossier(db_session)
    assert client.put(_url("partner", d.id), json={"summary": "no title"}, headers=auth_headers).status_code == 400
    assert client.put(_url("partner", d.id), json={"title": "x", "people_unit": "goats"},
                      headers=auth_headers).status_code == 400
    assert client.put(_url("partner", d.id), json={"title": "x", "people_reached": -1},
                      headers=auth_headers).status_code == 422
    assert client.put(_url("partner", d.id), json={"title": "x"}, headers=auth_headers).status_code == 200
    # No summary yet: it cannot be published.
    r = client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    assert r.status_code == 400 and "summary" in r.json()["detail"]
    # A published report cannot lose its summary.
    client.put(_url("partner", d.id), json={"summary": "Now it has one."}, headers=auth_headers)
    client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    assert client.put(_url("partner", d.id), json={"summary": ""}, headers=auth_headers).status_code == 400
    assert client.get(_url("partner", d.id), headers=auth_headers).json()["report"]["summary"] == "Now it has one."


def test_unknown_projects_and_missing_reports_are_404(client, auth_headers, db_session):
    d = _dossier(db_session)
    assert client.get(_url("partner", 99999), headers=auth_headers).status_code == 404
    assert client.get(_url("appeal", 99999), headers=auth_headers).status_code == 404
    assert client.post(_url("partner", d.id, "/publish"), headers=auth_headers).status_code == 404
    assert client.delete(_url("partner", d.id), headers=auth_headers).status_code == 404


# ── Admin: donation appeals (admin only) ─────────────────────────────

def test_appeal_report_is_admin_only(client, auth_headers, manager_headers, db_session):
    a = _appeal(db_session)
    assert client.put(_url("appeal", a.id), json={"title": "x"}, headers=manager_headers).status_code == 403
    r = client.put(_url("appeal", a.id), json=FULL, headers=auth_headers)
    assert r.status_code == 200 and r.json()["report"]["fundraising_project_id"] == a.id
    assert r.json()["report"]["project_id"] is None


def test_admin_lists_carry_the_report_status(client, auth_headers, db_session):
    d, other = _dossier(db_session), _dossier(db_session)
    a = _appeal(db_session)
    client.put(_url("partner", d.id), json=FULL, headers=auth_headers)
    client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    client.put(_url("appeal", a.id), json=FULL, headers=auth_headers)

    rows = {r["id"]: r for r in client.get("/api/project-proposals/", headers=auth_headers).json()["items"]}
    assert rows[d.id]["impact_report_status"] == "published"
    assert rows[other.id]["impact_report_status"] is None
    appeals = {r["id"]: r for r in client.get("/api/fundraising-projects/admin/list", headers=auth_headers).json()}
    assert appeals[a.id]["impact_report_status"] == "draft"


# ── Public ───────────────────────────────────────────────────────────

def test_a_draft_is_never_public(client, auth_headers, db_session):
    d, a = _dossier(db_session), _appeal(db_session)
    client.put(_url("partner", d.id), json=FULL, headers=auth_headers)
    client.put(_url("appeal", a.id), json=FULL, headers=auth_headers)

    items = _items(client)
    for key in ("p%d" % d.id, "f%d" % a.id):
        assert items[key]["has_impact_report"] is False and items[key]["impact_report"] is None
    assert client.get("/api/field-projects/%d" % d.id).json()["impact_report"] is None
    assert client.get("/api/field-projects/fundraising/%s" % a.slug).json()["impact_report"] is None


def test_published_reports_are_in_the_list_and_on_the_page(client, auth_headers, db_session):
    d, a = _dossier(db_session), _appeal(db_session)
    for kind, pid in (("partner", d.id), ("appeal", a.id)):
        client.put(_url(kind, pid), json=FULL, headers=auth_headers)
        client.post(_url(kind, pid, "/publish"), headers=auth_headers)

    items = _items(client)
    item = items["p%d" % d.id]
    assert item["has_impact_report"] is True
    assert item["impact_report"]["title"] == FULL["title"]
    assert item["impact_report"]["summary_ar"] == FULL["summary_ar"]
    assert "body" not in item["impact_report"]  # the list carries the headline only
    assert items["f%d" % a.id]["has_impact_report"] is True

    for detail in (client.get("/api/field-projects/%d" % d.id).json(),
                   client.get("/api/field-projects/fundraising/%s" % a.slug).json()):
        report = detail["impact_report"]
        assert detail["has_impact_report"] is True
        assert report["title_ar"] == FULL["title_ar"] and report["body_ar"] == FULL["body_ar"]
        assert report["people_reached"] == 48 and report["people_unit"] == "families"
        assert report["amount_spent_cents"] == 432050 and report["delivered_on"] == "2026-12-05"
        assert report["location"] == "Khan Younis" and report["published_at"]
        # Never who wrote it.
        assert "created_by" not in report and "updated_by" not in report


def test_unpublishing_takes_it_off_the_site(client, auth_headers, db_session):
    d = _dossier(db_session)
    client.put(_url("partner", d.id), json=FULL, headers=auth_headers)
    client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    client.post(_url("partner", d.id, "/unpublish"), headers=auth_headers)
    assert _items(client)["p%d" % d.id]["has_impact_report"] is False
    assert client.get("/api/field-projects/%d" % d.id).json()["impact_report"] is None


def test_an_archived_appeal_with_a_published_report_stays_on_the_site(client, auth_headers, db_session):
    a = _appeal(db_session, is_active=False, status="completed")
    assert "f%d" % a.id not in _items(client)
    assert client.get("/api/field-projects/fundraising/%s" % a.slug).status_code == 404

    client.put(_url("appeal", a.id), json=FULL, headers=auth_headers)
    assert client.get("/api/field-projects/fundraising/%s" % a.slug).status_code == 404  # a draft is not enough
    client.post(_url("appeal", a.id, "/publish"), headers=auth_headers)
    assert _items(client)["f%d" % a.id]["has_impact_report"] is True
    r = client.get("/api/field-projects/fundraising/%s" % a.slug)
    assert r.status_code == 200 and r.json()["impact_report"]["title"] == FULL["title"]


def test_a_report_on_a_proposal_not_yet_public_stays_hidden(client, auth_headers, db_session):
    d = _dossier(db_session, status="under_review")
    client.put(_url("partner", d.id), json=FULL, headers=auth_headers)
    client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    assert "p%d" % d.id not in _items(client)
    assert client.get("/api/field-projects/%d" % d.id).status_code == 404


def test_arabic_fields_are_optional(client, auth_headers, db_session):
    d = _dossier(db_session)
    client.put(_url("partner", d.id), json={"title": "Done", "summary": "It went well."}, headers=auth_headers)
    client.post(_url("partner", d.id, "/publish"), headers=auth_headers)
    report = client.get("/api/field-projects/%d" % d.id).json()["impact_report"]
    assert report["title_ar"] is None and report["summary_ar"] is None and report["body_ar"] is None
    assert report["people_reached"] is None and report["amount_spent_cents"] is None
