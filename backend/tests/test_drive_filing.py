"""Folders staff made by hand in the Drive's root, filed under a project.

The admin page "Drive folders to file" lists every folder in the root the site
does not follow, and files one: attached to a project without a folder, moved
into the Photos & videos of one that has a folder (merge), or turned into a
new completed donation appeal. Its photos and videos are then imported into
the media library. Migration 52; drive_filing.py.
"""
import io

import pytest
from PIL import Image

import drive_client
import drive_filing
import drive_folders
import drive_mirror
import media_imports
import project_codes
import site_media_store
from conftest import TestingSessionLocal
from models import (DriveFolderFiling, DrivePath, FundraisingProject, MediaAsset, MediaImport,
                    ProposalReport)
from tests.drive_fake import FakeDrive
from tests.test_google_drive import _dossier

ROOT = "shared-drive"
URL = "/api/drive-folders/unfiled"


@pytest.fixture
def drive(monkeypatch):
    fake = FakeDrive()
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", ROOT)
    monkeypatch.delenv("GOOGLE_DRIVE_ROOT_FOLDER_ID", raising=False)
    monkeypatch.delenv("SITE_MEDIA_STORAGE", raising=False)
    monkeypatch.setattr(site_media_store, "session_factory", TestingSessionLocal)
    monkeypatch.setattr(drive_filing, "session_factory", TestingSessionLocal)
    monkeypatch.setattr(drive_folders, "_cursors", {})
    drive_filing.reset_cache()
    drive_client.set_client_for_tests(fake)
    yield fake
    drive_client.reset_for_tests()
    drive_filing.reset_cache()


@pytest.fixture(autouse=True)
def store(monkeypatch):
    import email_service
    import s3_service
    objects = {}
    monkeypatch.setattr(s3_service, "upload_file",
                        lambda content, key, **kw: objects.__setitem__(key, content) or key)
    monkeypatch.setattr(s3_service, "download_file", lambda key: objects.get(key))
    for name in ("send_proposal_funded", "send_report_received", "send_proposal_approved"):
        monkeypatch.setattr(email_service, name, lambda **kw: True)
    return objects


def _jpeg(color=(200, 120, 40)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), color).save(buf, "JPEG")
    return buf.getvalue()


def _loose(drive, name="Winter 2025 — blankets", photos=3, videos=0, nested=0):
    """A folder staff made in the root, with photos, videos and a document."""
    top = drive.create_folder(name, ROOT)["id"]
    for i in range(photos):
        drive.add_file("IMG_%d.jpg" % i, top, "image/jpeg", _jpeg((i * 40 % 255, 80, 90)))
    for i in range(videos):
        drive.add_file("VID_%d.mp4" % i, top, "video/mp4", b"not really a video")
    drive.add_file("budget.xlsx", top, "application/vnd.ms-excel", b"xls", thumbnail=False)
    if nested:
        sub = drive.create_folder("Day 2", top)["id"]
        for i in range(nested):
            drive.add_file("day2_%d.jpg" % i, sub, "image/jpeg", _jpeg())
    return top


def _appeal(db, title="Winter blankets", folder=None):
    """An appeal as the admin creates it: with its project number."""
    p = FundraisingProject(title=title, slug="appeal-%s" % title.lower().replace(" ", "-"),
                           short_description="s", goal_cents=100000, status="active")
    db.add(p)
    project_codes.ensure_project_no(db, p)
    db.commit()
    db.refresh(p)
    return p


def _code(db, record):
    """"P7", what staff pick in the list and attach_to sends."""
    db.refresh(record)
    return project_codes.project_code(record)


def _path(drive, file_id):
    names = [drive.files[file_id]["name"]]
    parent = drive.files[file_id]["parents"][0]
    while parent in drive.files:
        names.append(drive.files[parent]["name"])
        parent = drive.files[parent]["parents"][0]
    assert parent == ROOT
    return "/".join(reversed(names))


# ── The list ──────────────────────────────────────────────────────────

def test_lists_only_folders_the_site_does_not_follow(client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=2, videos=1, nested=2)
    drive.add_file("stray.jpg", ROOT, "image/jpeg", _jpeg())          # a file, not a folder

    # Everything the site follows, or made, stays out of the list.
    category = drive_folders.projects_folder(db_session)
    website = site_media_store.folder_for(db_session, "")
    appeal = _appeal(db_session)
    drive_folders.ensure_fundraising_folders(db_session, appeal)
    dossier = _dossier(db_session)
    dossier.drive_folder_id = drive.create_folder("Project 1 — old name", ROOT)["id"]
    report = ProposalReport(proposal_id=dossier.id, report_no=1, narrative="n",
                            drive_folder_id=drive.create_folder("Report 1", ROOT)["id"])
    db_session.add(report)
    db_session.commit()
    drive.create_folder("orphan the site made", ROOT, app_properties={"myzakat": "1"})
    drive.create_folder("1. Partner projects", ROOT)   # adopted by name, never someone's folder

    r = client.get(URL, headers=auth_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["enabled"] is True
    assert [f["id"] for f in body["folders"]] == [loose]
    folder = body["folders"][0]
    assert (folder["name"], folder["images"], folder["videos"], folder["more"]) == \
        ("Winter 2025 — blankets", 4, 1, False)
    assert folder["web_view_link"].endswith(loose)
    assert folder["created_time"] and folder["modified_time"]
    assert 1 <= len(folder["samples"]) <= drive_filing.SAMPLES_PER_FOLDER
    assert body["loose_files"] == 1
    assert category and website        # really exist in the fake, and were excluded

    # The picker: approved partner projects and every appeal, with or without a
    # folder, each named by its project number (the dossier's given by the
    # listing's catch-up: it was approved without one).
    targets = {t["code"]: t for t in body["targets"]}
    assert targets[_code(db_session, appeal)]["has_folder"] is True
    assert targets[_code(db_session, dossier)]["has_folder"] is True
    assert (targets[_code(db_session, dossier)]["kind"], targets[_code(db_session, appeal)]["kind"]) \
        == ("proposal", "fundraising")


def test_counting_stops_at_the_cap_and_the_list_is_cached(client, db_session, drive, auth_headers,
                                                          monkeypatch):
    monkeypatch.setattr(drive_filing, "COUNT_CAP", 3)
    _loose(drive, photos=5)
    first = client.get(URL, headers=auth_headers).json()["folders"][0]
    assert (first["images"], first["more"]) == (3, True)

    calls = drive.list_calls
    client.get(URL, headers=auth_headers)
    assert drive.list_calls == calls                    # served from the cache
    client.get(URL + "?refresh=true", headers=auth_headers)
    assert drive.list_calls > calls


def test_the_list_needs_an_admin_and_says_when_drive_is_off(client, drive, auth_headers,
                                                            manager_headers):
    assert client.get(URL, headers=manager_headers).status_code == 403
    drive_client.set_client_for_tests(None)
    body = client.get(URL, headers=auth_headers).json()
    assert body["enabled"] is False and body["folders"] == []


def test_a_previewed_thumbnail_is_proxied_for_admins_only(client, drive, auth_headers,
                                                          manager_headers):
    _loose(drive, photos=1)
    sample = client.get(URL, headers=auth_headers).json()["folders"][0]["samples"][0]
    path = URL + "/thumbnails/%s" % sample["file_id"]
    r = client.get(path, headers=auth_headers)
    assert r.status_code == 200 and r.content == b"thumb:" + sample["file_id"].encode()
    assert client.get(path, headers=manager_headers).status_code == 404
    assert client.get(path).status_code == 404
    # Never an arbitrary Drive file: only what the list showed.
    other = drive.add_file("secret.jpg", ROOT, "image/jpeg", _jpeg())["id"]
    assert client.get(URL + "/thumbnails/%s" % other, headers=auth_headers).status_code == 404


# ── Attach ────────────────────────────────────────────────────────────

def test_attach_to_an_appeal_without_a_folder_then_the_worker_files_it(
        client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=2, videos=1)
    appeal = _appeal(db_session)
    client.get(URL, headers=auth_headers)               # the counts the message uses

    code = _code(db_session, appeal)
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers,
                    json={"attach_to": code.lower()})          # "p1": typed any way
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["action"], out["code"], out["images"], out["videos"]) == ("attach", code, 2, 1)
    assert out["destination"] == "1. Projects/%s — Winter blankets" % code
    assert "2 photos and 1 video will be imported for review" in out["message"]

    db_session.refresh(appeal)
    assert appeal.drive_folder_id == loose and appeal.drive_folder_applied is None
    assert drive.files[appeal.drive_media_folder_id]["parents"] == [loose]
    assert drive.files[appeal.drive_media_folder_id]["name"] == "3. Photos & videos"
    assert drive.files[appeal.drive_agreement_folder_id]["parents"] == [loose]
    assert drive.files[appeal.drive_reports_folder_id]["parents"] == [loose]

    # The scan ran straight after the filing: everything is queued for review.
    rows = db_session.query(MediaImport).filter_by(fundraising_project_id=appeal.id).all()
    assert sorted(r.kind for r in rows) == ["image", "image", "video"]
    assert {r.source for r in rows} == {"drive_folder"} and not any(r.publish for r in rows)

    # The worker moves and renames it into the layout.
    drive_folders.reorganise(db_session)
    assert _path(drive, loose) == "1. Projects/%s — Winter blankets" % code

    # And the photos become assets waiting for review, originals left in place.
    assert media_imports.process_pending(db_session) >= 2
    assets = db_session.query(MediaAsset).filter_by(fundraising_project_id=appeal.id,
                                                    media_type="image").all()
    assert len(assets) == 2 and {a.status for a in assets} == {"submitted"}
    assert {a.source for a in assets} == {"drive"}
    for asset in assets:
        assert drive.files[asset.drive_file_id]["parents"] == [loose]

    # Filed folders leave the list.
    assert client.get(URL, headers=auth_headers).json()["folders"] == []


def test_attach_adopts_an_existing_photos_folder_and_partner_projects_must_be_approved(
        client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=1)
    own = drive.create_folder("3. Photos & videos", loose)["id"]
    # Not approved: no project number, so no code to name it by.
    pending = _dossier(db_session, status="submitted")
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={"attach_to": "P99"})
    assert r.status_code == 404 and "There is no project P99" in r.json()["detail"]
    # Reopened after approval: it keeps its number, but has no folder for now.
    pending.project_no = 98
    db_session.commit()
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={"attach_to": "P98"})
    assert r.status_code == 409 and "not approved" in r.json()["detail"]

    dossier = _dossier(db_session, status="completed")
    project_codes.ensure_project_no(db_session, dossier)
    db_session.commit()
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers,
                    json={"attach_to": _code(db_session, dossier)})
    assert r.status_code == 200, r.text
    db_session.refresh(dossier)
    assert dossier.drive_folder_id == loose and dossier.drive_media_folder_id == own
    assert dossier.drive_reports_folder_id and dossier.drive_agreement_folder_id
    assert r.json()["public_page"] == "/completed-projects/%d" % dossier.id
    assert db_session.query(MediaImport).filter_by(proposal_id=dossier.id).count() == 1


def test_attach_to_a_record_with_a_folder_is_refused_and_merge_moves_it_inside(
        client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=2)
    appeal = _appeal(db_session)
    drive_folders.ensure_fundraising_folders(db_session, appeal)

    r = client.post(URL + "/%s/file" % loose, headers=auth_headers,
                    json={"attach_to": _code(db_session, appeal)})
    assert r.status_code == 409
    body = r.json()
    assert body["reason"] == "has_folder" and "already has its own Drive folder" in body["detail"]
    assert body["merge_into"] == "%s — Winter blankets/3. Photos & videos" % _code(db_session, appeal)
    assert drive.files[loose]["parents"] == [ROOT]      # nothing moved
    assert db_session.query(DriveFolderFiling).count() == 0

    r = client.post(URL + "/%s/file" % loose, headers=auth_headers,
                    json={"attach_to": _code(db_session, appeal), "merge": True})
    assert r.status_code == 200, r.text
    assert r.json()["action"] == "merge"
    db_session.refresh(appeal)
    assert drive.files[loose]["parents"] == [appeal.drive_media_folder_id]
    assert drive.files[loose]["name"] == "Winter 2025 — blankets"       # kept as staff named it
    assert appeal.drive_folder_id != loose
    assert db_session.query(MediaImport).filter_by(fundraising_project_id=appeal.id).count() == 2


def test_create_makes_a_completed_appeal_with_no_misleading_progress(
        client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=1)
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={"create": {
        "title": "  Ramadan   food parcels ", "short_description": "Parcels for 200 families.",
        "location": "Rafah", "completed_on": "2025-04-01"}})
    assert r.status_code == 200, r.text
    out = r.json()
    appeal = db_session.query(FundraisingProject).filter_by(id=out["record_id"]).one()
    assert (appeal.title, appeal.status, appeal.is_active) == ("Ramadan food parcels", "completed", True)
    assert (appeal.goal_cents, appeal.spent_cents) == (0, 0)
    assert appeal.slug == "ramadan-food-parcels" and appeal.drive_folder_id == loose
    assert out["public_page"] == "/projects/ramadan-food-parcels"
    # A new project: the next number, named in the reply and the destination.
    assert appeal.project_no == 1
    assert out["code"] == "P1" and out["destination"] == "1. Projects/P1 — Ramadan food parcels"

    # The public serializers: no goal (the progress bar hides), place and date shown.
    page = client.get("/api/field-projects/fundraising/ramadan-food-parcels").json()
    assert page["completed"] is True
    assert page["location"] == "Rafah" and page["completed_at"] == "2025-04-01"
    assert page["fundraising"]["goal_amount"] == 0 and page["fundraising"]["progress_percent"] == 0

    # With an amount spent, the goal is that amount: 100 %, never "still needed".
    loose2 = _loose(drive, name="Well repair", photos=0)
    r = client.post(URL + "/%s/file" % loose2, headers=auth_headers, json={"create": {
        "title": "Ramadan food parcels", "short_description": "s", "spent_usd": 1250.5}})
    second = db_session.query(FundraisingProject).filter_by(id=r.json()["record_id"]).one()
    assert second.slug == "ramadan-food-parcels-2"
    assert (second.goal_cents, second.spent_cents) == (125050, 125050)
    listed = client.get("/api/fundraising-projects/admin/list", headers=auth_headers).json()
    row = next(p for p in listed if p["id"] == second.id)
    assert row["progress_percent"] == 100.0 and row["remaining_amount"] == 0

    # The edit form can save a completed appeal without a goal, but not an open one.
    r = client.put("/api/fundraising-projects/%d" % appeal.id, headers=auth_headers,
                   json={"goal_amount": 0, "title": "Ramadan food parcels 2025"})
    assert r.status_code == 200, r.text
    r = client.put("/api/fundraising-projects/%d" % appeal.id, headers=auth_headers,
                   json={"status": "active"})
    assert r.status_code == 400


def test_create_validates_its_fields(client, drive, auth_headers):
    loose = _loose(drive, photos=0)
    for create, words in (
        ({"title": "", "short_description": "s"}, "title"),
        ({"title": "t", "short_description": " "}, "short description"),
        ({"title": "t", "short_description": "s", "spent_usd": -3}, "out of range"),
        ({"title": "t", "short_description": "s", "completed_on": "2999-01-01"}, "future"),
    ):
        r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={"create": create})
        assert r.status_code in (400, 422) and (r.status_code == 422 or words in r.json()["detail"])
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers,
                    json={"attach_to": "X-1"})
    assert r.status_code == 400
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={})
    assert r.status_code == 400


def test_only_a_loose_folder_in_the_root_can_be_filed(client, db_session, drive, auth_headers):
    appeal = _appeal(db_session)
    drive_folders.ensure_fundraising_folders(db_session, appeal)
    other = _appeal(db_session, "Second")
    # A folder the site follows.
    r = client.post(URL + "/%s/file" % appeal.drive_folder_id, headers=auth_headers,
                    json={"attach_to": _code(db_session, other)})
    assert r.status_code == 409
    # A folder inside another one.
    inner = drive.create_folder("inner", _loose(drive))["id"]
    r = client.post(URL + "/%s/file" % inner, headers=auth_headers,
                    json={"attach_to": _code(db_session, other)})
    assert r.status_code == 409
    # Gone.
    r = client.post(URL + "/nope/file", headers=auth_headers,
                    json={"attach_to": _code(db_session, other)})
    assert r.status_code == 404


def test_only_admins_file(client, drive, manager_headers):
    loose = _loose(drive)
    r = client.post(URL + "/%s/file" % loose, headers=manager_headers,
                    json={"create": {"title": "t", "short_description": "s"}})
    assert r.status_code == 403


# ── Import ────────────────────────────────────────────────────────────

def test_publish_now_makes_the_photos_public_on_the_page(client, db_session, drive, auth_headers,
                                                         admin_user):
    loose = _loose(drive, photos=2)
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={
        "create": {"title": "Clinic", "short_description": "s"}, "publish": True})
    assert "published on its page" in r.json()["message"]
    media_imports.process_pending(db_session)
    assets = db_session.query(MediaAsset).filter_by(fundraising_project_id=r.json()["record_id"]).all()
    assert len(assets) == 2 and {a.status for a in assets} == {"public"}
    assert {a.reviewed_by_id for a in assets} == {admin_user.id}
    page = client.get("/api/field-projects/fundraising/clinic").json()
    assert len(page["media"]) == 2


def test_the_import_is_idempotent_and_skips_files_already_in_the_library(
        client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=3)
    # One photo is already a media asset (say, a field upload into that folder).
    known = next(f["id"] for f in drive.list_folder(loose) if f["name"] == "IMG_0.jpg")
    db_session.add(MediaAsset(object_key="k/known.jpg", filename="IMG_0.jpg", media_type="image",
                              content_type="image/jpeg", drive_file_id=known))
    db_session.commit()

    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={
        "create": {"title": "Water", "short_description": "s"}})
    filing = db_session.query(DriveFolderFiling).one()
    assert (filing.status, filing.images_queued, filing.skipped) == ("done", 2, 1)

    # A second scan of the same filing queues nothing new.
    filing.status = "pending"
    db_session.commit()
    assert drive_filing.scan_pending(db_session) == 1
    db_session.refresh(filing)
    assert db_session.query(MediaImport).filter_by(filing_id=filing.id).count() == 2
    assert (filing.images_queued, filing.skipped) == (2, 1)

    # Imported twice over? Never: one asset per Drive file.
    media_imports.process_pending(db_session)
    media_imports.process_pending(db_session)
    assert db_session.query(MediaAsset).filter_by(
        fundraising_project_id=r.json()["record_id"]).count() == 2


def test_a_drive_failure_while_scanning_is_retried_then_reported(client, db_session, drive,
                                                                 auth_headers):
    loose = _loose(drive, photos=1)
    drive.fail_list_ids.add(loose)
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={
        "create": {"title": "Shelter", "short_description": "s"}})
    assert r.status_code == 200                      # the filing itself stands
    filing = db_session.query(DriveFolderFiling).one()
    assert filing.status == "pending" and filing.attempts == 1

    drive_mirror.run_pass(db_session)                # the worker retries
    db_session.refresh(filing)
    assert filing.attempts == 2 and filing.status == "pending"
    drive_filing.scan_pending(db_session)
    db_session.refresh(filing)
    assert filing.status == "failed" and "could not be read" in filing.error

    # Shown to staff with the latest filings.
    recent = client.get(URL, headers=auth_headers).json()["recent"]
    assert recent[0]["status"] == "failed"


def test_one_bad_file_does_not_stop_the_others(client, db_session, drive, auth_headers):
    loose = _loose(drive, photos=2)
    drive.add_file("broken.jpg", loose, "image/jpeg", b"not a jpeg")
    r = client.post(URL + "/%s/file" % loose, headers=auth_headers, json={
        "create": {"title": "Schools", "short_description": "s"}})
    for _ in range(3):
        media_imports.process_pending(db_session)
    rows = db_session.query(MediaImport).filter_by(filing_id=r.json()["filing_id"]).all()
    assert sorted(r.status for r in rows) == ["done", "done", "failed"]
    recent = client.get(URL, headers=auth_headers).json()["recent"][0]
    assert recent["imports"]["done"] == 2 and recent["imports"]["failed"] == 1


def test_deleting_an_imported_asset_leaves_the_original_in_drive(client, db_session, drive,
                                                                 auth_headers, monkeypatch):
    import media_library_upload
    monkeypatch.setattr(media_library_upload, "delete_file", lambda key, cleanup_db=True: True)
    loose = _loose(drive, photos=1)
    client.post(URL + "/%s/file" % loose, headers=auth_headers, json={
        "create": {"title": "Orphans", "short_description": "s"}})
    media_imports.process_pending(db_session)
    asset = db_session.query(MediaAsset).filter(MediaAsset.drive_file_id.isnot(None)).one()
    file_id = asset.drive_file_id
    r = client.delete("/api/media-library/%d" % asset.id, headers=auth_headers)
    assert r.status_code in (200, 204), r.text
    assert drive.files[file_id]["trashed"] is False
