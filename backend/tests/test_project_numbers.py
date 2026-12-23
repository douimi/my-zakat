"""One project number, P1, P2, P3…, shared by partner projects and donation appeals.

The owner's decision of 2026-12-23 (migration 54, project_codes.py). A donation
appeal is numbered when it is created; a partner project when it is approved;
an application not yet approved has no number and no code. A number is never
given twice, across both tables.
"""
from datetime import datetime, timedelta

import pytest

import project_codes
import proposal_service as svc
from models import FundraisingProject, ProjectProposal
from tests.test_google_drive import _dossier


@pytest.fixture(autouse=True)
def _quiet_email(monkeypatch):
    import email_service
    for name in ("send_proposal_funded", "send_report_received", "send_proposal_approved",
                 "send_proposal_rejected", "send_proposal_changes_requested"):
        if hasattr(email_service, name):
            monkeypatch.setattr(email_service, name, lambda **kw: True)


def _appeal(db, title="Winter blankets", created_at=None):
    p = FundraisingProject(title=title, slug="appeal-%s" % title.lower().replace(" ", "-"),
                           short_description="s", goal_cents=100000, status="active")
    if created_at is not None:
        p.created_at = created_at
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _create_appeal(client, auth_headers, title):
    slug = title.lower().replace(" ", "-")
    r = client.post("/api/fundraising-projects/", headers=auth_headers, json={
        "title": title, "slug": slug, "short_description": "s", "goal_amount": 1000})
    assert r.status_code == 201, r.text
    return r.json()


# ── Codes ─────────────────────────────────────────────────────────────

def test_codes_are_p_and_the_number():
    assert project_codes.code_for(1) == "P1"
    assert project_codes.code_for(12) == "P12"
    assert project_codes.code_for(None) is None


@pytest.mark.parametrize("typed,number", [
    ("P7", 7), ("p7", 7), ("P 7", 7), ("7", 7), ("#7", 7), ("P-0007", 7), (" p12 ", 12),
])
def test_codes_are_read_the_way_people_type_them(typed, number):
    assert project_codes.parse_code(typed) == number


@pytest.mark.parametrize("typed", ["", "P", "P0", "A3", "water", "P7x", None])
def test_anything_else_is_not_a_code(typed):
    assert project_codes.parse_code(typed) is None


# ── Allocation ────────────────────────────────────────────────────────

def test_an_appeal_created_in_the_admin_gets_the_next_number(client, auth_headers, db_session):
    first = _create_appeal(client, auth_headers, "Winter blankets")
    second = _create_appeal(client, auth_headers, "Food parcels")
    assert (first["code"], second["code"]) == ("P1", "P2")
    row = db_session.query(FundraisingProject).filter_by(id=second["id"]).one()
    assert row.project_no == 2


def test_an_application_has_no_number_until_it_is_approved(client, auth_headers, db_session):
    d = _dossier(db_session, status="submitted")
    r = client.get("/api/project-proposals/%d" % d.id, headers=auth_headers)
    assert r.json()["code"] is None

    r = client.patch("/api/project-proposals/%d/status" % d.id, headers=auth_headers,
                     json={"status": "under_review"})
    assert r.status_code == 200, r.text
    assert r.json()["code"] is None

    r = client.patch("/api/project-proposals/%d/status" % d.id, headers=auth_headers,
                     json={"status": "approved"})
    assert r.status_code == 200, r.text
    assert r.json()["code"] == "P1"
    db_session.refresh(d)
    assert d.project_no == 1


def test_a_rejected_application_gets_no_number(db_session):
    d = _dossier(db_session, status="under_review")
    svc.record_decision(db_session, d, status="rejected", decision_comment="No budget.",
                        internal_note=None, reviewer_id=None)
    assert d.project_no is None


def test_both_kinds_share_one_sequence(client, auth_headers, db_session):
    _create_appeal(client, auth_headers, "Winter blankets")                     # P1
    d = _dossier(db_session, status="under_review")
    svc.record_decision(db_session, d, status="approved", decision_comment=None,
                        internal_note=None, reviewer_id=None)                    # P2
    appeal = _create_appeal(client, auth_headers, "Food parcels")               # P3
    assert d.project_no == 2
    assert appeal["code"] == "P3"


def test_a_number_is_never_given_twice(db_session):
    """Neither to the same record (idempotent) nor across the two tables."""
    appeal = _appeal(db_session)
    d = _dossier(db_session)
    a = project_codes.ensure_project_no(db_session, appeal)
    assert project_codes.ensure_project_no(db_session, appeal) == a        # kept, not re-given
    p = project_codes.ensure_project_no(db_session, d)
    db_session.commit()
    assert a != p
    numbers = ([n for (n,) in db_session.query(FundraisingProject.project_no).all()]
               + [n for (n,) in db_session.query(ProjectProposal.project_no).all()])
    numbers = [n for n in numbers if n is not None]
    assert len(numbers) == len(set(numbers)) == 2


def test_the_next_number_follows_the_highest_in_either_table(db_session):
    _appeal(db_session).project_no = 11
    db_session.commit()
    d = _dossier(db_session)
    assert project_codes.ensure_project_no(db_session, d) == 12


def test_a_reopened_project_keeps_its_number(db_session):
    d = _dossier(db_session, status="under_review")
    svc.record_decision(db_session, d, status="approved", decision_comment=None,
                        internal_note=None, reviewer_id=None)
    number = d.project_no
    svc.record_decision(db_session, d, status="under_review", decision_comment=None,
                        internal_note=None, reviewer_id=None)
    svc.record_decision(db_session, d, status="approved", decision_comment=None,
                        internal_note=None, reviewer_id=None)
    assert d.project_no == number == 1


def test_find_by_number_looks_in_both_tables(db_session):
    appeal = _appeal(db_session)
    d = _dossier(db_session)
    appeal.project_no, d.project_no = 3, 4
    db_session.commit()
    assert project_codes.find_by_number(db_session, 3).id == appeal.id
    found = project_codes.find_by_number(db_session, 4)
    assert isinstance(found, ProjectProposal) and found.id == d.id
    assert project_codes.find_by_number(db_session, 5) is None


# ── Catch-up ──────────────────────────────────────────────────────────

def test_the_catch_up_numbers_what_slipped_through_in_creation_order(db_session):
    """As migration 54 does: every appeal, and every partner project from
    approval on, by creation date, after the highest number in use."""
    now = datetime.utcnow()
    numbered = _appeal(db_session, "Already numbered", created_at=now - timedelta(days=50))
    numbered.project_no = 5
    late_appeal = _appeal(db_session, "Late appeal", created_at=now - timedelta(days=1))
    early_appeal = _appeal(db_session, "Early appeal", created_at=now - timedelta(days=30))
    approved = _dossier(db_session, status="funded")
    approved.submitted_at = now - timedelta(days=10)
    pending = _dossier(db_session, status="submitted")
    db_session.commit()

    assert project_codes.number_missing(db_session) == 3

    for row in (late_appeal, early_appeal, approved, pending, numbered):
        db_session.refresh(row)
    assert (early_appeal.project_no, approved.project_no, late_appeal.project_no) == (6, 7, 8)
    assert pending.project_no is None
    assert numbered.project_no == 5
    assert project_codes.number_missing(db_session) == 0             # idempotent


def test_the_catch_up_numbers_a_project_that_has_a_drive_folder(db_session):
    d = _dossier(db_session, status="under_review")       # reopened after approval
    d.drive_folder_id = "folder-x"
    db_session.commit()
    project_codes.number_missing(db_session)
    db_session.refresh(d)
    assert d.project_no == 1
