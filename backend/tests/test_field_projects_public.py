"""Completed field projects on the public site (GET /api/field-projects)."""
import itertools
from datetime import datetime, timedelta

from models import MediaAsset, ProjectProposal, ProposalAgreement, ProposalVersion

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


def _media(db, dossier, status="public", kind="image"):
    a = MediaAsset(object_key="workspaces/1/fp-%d.jpg" % next(_n), filename="x.jpg", media_type=kind,
                   content_type="image/jpeg", size_bytes=1, search_text="", status=status,
                   project_id=dossier.id)
    db.add(a)
    db.commit()
    return a


def test_only_completed_projects_with_published_media_are_listed(client, db_session):
    shown = _dossier(db_session)
    _media(db_session, shown)
    _media(db_session, shown, kind="video")
    no_media = _dossier(db_session)
    _media(db_session, no_media, status="submitted")
    running = _dossier(db_session, status="funded")
    _media(db_session, running)

    body = client.get("/api/field-projects").json()
    ids = [i["id"] for i in body["items"]]
    assert shown.id in ids and no_media.id not in ids and running.id not in ids
    item = next(i for i in body["items"] if i["id"] == shown.id)
    assert (item["title"], item["location"], item["beneficiaries"]) == ("Food parcels, Khan Younis", "Khan Younis", 48)
    assert (item["photos"], item["videos"]) == (1, 1)
    assert item["cover_url"].endswith("/thumb")


def test_the_newest_come_first_and_the_limit_holds(client, db_session):
    old, new = _dossier(db_session, days_ago=30), _dossier(db_session, days_ago=0)
    for d in (old, new):
        _media(db_session, d)
    items = client.get("/api/field-projects?limit=1").json()["items"]
    assert [i["id"] for i in items] == [new.id]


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


def test_an_unpublished_project_page_is_not_found(client, db_session):
    d = _dossier(db_session)
    assert client.get("/api/field-projects/%d" % d.id).status_code == 404
