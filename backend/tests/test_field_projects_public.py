"""Every project on the public site, proposals and fundraising (GET /api/field-projects)."""
import itertools
from datetime import datetime, timedelta

from models import FundraisingProject, MediaAsset, ProjectProposal, ProposalAgreement, ProposalVersion

_n = itertools.count(1)


def _dossier(db, status="completed", days_ago=1, agreement=True):
    d = ProjectProposal(email="t%d@example.com" % next(_n), full_name="Private Applicant Name",
                        status=status, reviewed_at=datetime.utcnow() - timedelta(days=days_ago))
    db.add(d)
    db.flush()
    v = ProposalVersion(
        proposal_id=d.id, version_no=1, full_name="Private Applicant Name", national_id="SECRET-ID",
        date_of_birth_year=1990, place_of_residence="Home address", mobile_number="+970 555",
        email=d.email, educational_level="x", project_name="Rice for families",
        project_description="Private story about the applicant", problem_solved="p",
        target_beneficiaries="t", community_impact="c", expected_impact="e",
        implementation_steps="s", implementation_location="Al-Mawasi\nnear the tent of X",
        required_materials="m", expected_duration="w", continuity_plan="c", feasibility="f",
        expected_challenges="x", number_of_beneficiaries=50, cost_per_unit_usd=90.0,
        unit_type="family", additional_expenses_usd=0.0, total_amount_usd=4500.0)
    db.add(v)
    db.flush()
    d.current_version_id = v.id
    if agreement:
        db.add(ProposalAgreement(
            proposal_id=d.id, project_title="Food parcels, Khan Younis", location="Khan Younis",
            field_representative="Rep", approved_funding_usd=4500.0, target_count=48,
            target_label="families", distribution_per_beneficiary="x", total_planned_distribution="y"))
    db.commit()
    db.refresh(d)
    return d


def _appeal(db, status="active", is_active=True, featured=False):
    n = next(_n)
    p = FundraisingProject(title="Appeal %d" % n, slug="appeal-%d" % n, short_description="s",
                           goal_cents=100000, status=status, is_active=is_active, is_featured=featured)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _media(db, project, status="public", kind="image"):
    a = MediaAsset(object_key="workspaces/1/fp-%d.jpg" % next(_n), filename="x.jpg", media_type=kind,
                   content_type="image/jpeg", size_bytes=1, search_text="", status=status)
    if isinstance(project, FundraisingProject):
        a.fundraising_project_id = project.id
    else:
        a.project_id = project.id
    db.add(a)
    db.commit()
    return a


def _items(client):
    return {i["key"]: i for i in client.get("/api/field-projects").json()["items"]}


def test_proposals_from_approval_onwards_are_listed_completed_or_not(client, db_session):
    done = _dossier(db_session)
    _media(db_session, done)
    _media(db_session, done, kind="video")
    running = _dossier(db_session, status="funded")
    approved = _dossier(db_session, status="approved")
    applied = _dossier(db_session, status="submitted")
    rejected = _dossier(db_session, status="rejected")

    items = _items(client)
    assert "p%d" % applied.id not in items and "p%d" % rejected.id not in items
    item = items["p%d" % done.id]
    assert item["kind"] == "proposal" and item["completed"] is True
    assert (item["title"], item["location"], item["beneficiaries"]) == ("Food parcels, Khan Younis", "Khan Younis", 48)
    assert (item["photos"], item["videos"]) == (1, 1)
    assert item["cover_url"].endswith("/thumb")
    assert item["page"] == "/completed-projects/%d" % done.id
    for d in (running, approved):
        assert items["p%d" % d.id]["completed"] is False
        assert items["p%d" % d.id]["photos"] == 0 and items["p%d" % d.id]["cover_url"] is None


def test_a_project_still_running_shows_its_published_photos(client, db_session):
    running = _dossier(db_session, status="funded")
    _media(db_session, running)
    _media(db_session, running, status="submitted")
    item = _items(client)["p%d" % running.id]
    assert (item["completed"], item["photos"]) == (False, 1)


def test_fundraising_projects_are_listed_with_their_donation_data(client, db_session):
    open_appeal = _appeal(db_session)
    finished = _appeal(db_session, status="completed")
    _media(db_session, finished)
    archived = _appeal(db_session, is_active=False)
    archived_with_photos = _appeal(db_session, is_active=False)
    _media(db_session, archived_with_photos)

    items = _items(client)
    assert "f%d" % archived.id not in items
    assert items["f%d" % archived_with_photos.id]["photos"] == 1
    item = items["f%d" % open_appeal.id]
    assert item["kind"] == "fundraising" and item["completed"] is False
    assert item["fundraising"]["slug"] == open_appeal.slug and item["fundraising"]["goal_amount"] == 1000.0
    done = items["f%d" % finished.id]
    assert done["completed"] is True and done["photos"] == 1
    assert done["page"] == "/projects/%s" % finished.slug


def test_projects_with_photos_come_first_then_open_appeals(client, db_session):
    plain = _dossier(db_session, status="funded")
    appeal = _appeal(db_session)
    shown = _dossier(db_session, status="funded")
    _media(db_session, shown)
    keys = list(_items(client))
    assert keys.index("p%d" % shown.id) < keys.index("f%d" % appeal.id) < keys.index("p%d" % plain.id)


def test_the_limit_holds_and_the_total_counts_everything(client, db_session):
    for _ in range(3):
        _appeal(db_session)
    body = client.get("/api/field-projects?limit=1").json()
    assert len(body["items"]) == 1 and body["total"] >= 3


def test_nothing_personal_ever_leaves(client, db_session):
    d = _dossier(db_session, agreement=False)
    _media(db_session, d)
    text = client.get("/api/field-projects/%d" % d.id).text + client.get("/api/field-projects").text
    for secret in ("Private Applicant Name", "SECRET-ID", "+970 555", "Home address", d.email,
                   "Private story", "near the tent"):
        assert secret not in text
    detail = client.get("/api/field-projects/%d" % d.id).json()
    assert detail["title"] == "Rice for families" and detail["location"] == "Al-Mawasi"


def test_the_page_lists_every_published_photo_and_video(client, db_session):
    d = _dossier(db_session)
    a, b = _media(db_session, d), _media(db_session, d, kind="video")
    _media(db_session, d, status="private")
    media = client.get("/api/field-projects/%d" % d.id).json()["media"]
    assert [m["id"] for m in media] == [a.id, b.id]


def test_a_proposal_page_exists_from_approval_onwards_only(client, db_session):
    running = _dossier(db_session, status="funded")
    body = client.get("/api/field-projects/%d" % running.id).json()
    assert body["completed"] is False and body["media"] == []
    applied = _dossier(db_session, status="submitted")
    assert client.get("/api/field-projects/%d" % applied.id).status_code == 404


def test_a_fundraising_page_shows_its_published_media(client, db_session):
    appeal = _appeal(db_session)
    a = _media(db_session, appeal)
    _media(db_session, appeal, status="submitted")
    body = client.get("/api/field-projects/fundraising/%s" % appeal.slug).json()
    assert [m["id"] for m in body["media"]] == [a.id]
    assert body["fundraising"]["title"] == appeal.title
    archived = _appeal(db_session, is_active=False)
    assert client.get("/api/field-projects/fundraising/%s" % archived.slug).status_code == 404
    assert client.get("/api/field-projects/fundraising/nope").status_code == 404
