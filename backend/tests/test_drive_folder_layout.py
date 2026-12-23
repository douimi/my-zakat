"""The Shared Drive sorted into Projects and Website.

    1. Projects/  P7 — <name>/   1. Agreement  2. Reports/Report N  3. Photos & videos
    1. Projects/  P3 — <title>/  1. Agreement  2. Reports  3. Photos & videos
    2. Website/           (the site-media tree)

P7 is the project number both kinds share (project_codes.py, migration 54).

New folders are created in place; existing ones (the old "Project 7 — …",
"Fundraising 3 — …" and "Website" in the root) are moved and renamed by id by
the worker (drive_folders.reorganise), a few per pass, touching only folders
whose name or place differs from what was last applied. Migration 51.
"""
import logging

import pytest

import drive_client
import drive_folders
import drive_mirror
import log_events as ev
import site_media_store
from conftest import TestingSessionLocal
from models import DrivePath, FundraisingProject, ProposalReport
import project_codes
from project_codes import code_for
from tests.drive_fake import FakeDrive
from tests.test_google_drive import _dossier

FOLDER = drive_client.FOLDER_MIME
ROOT = "shared-drive"


@pytest.fixture
def drive(monkeypatch):
    fake = FakeDrive()
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", ROOT)
    monkeypatch.delenv("GOOGLE_DRIVE_ROOT_FOLDER_ID", raising=False)
    monkeypatch.setattr(site_media_store, "session_factory", TestingSessionLocal)
    monkeypatch.setattr(drive_folders, "_cursors", {})
    drive_client.set_client_for_tests(fake)
    yield fake
    drive_client.reset_for_tests()


@pytest.fixture(autouse=True)
def _quiet_email(monkeypatch):
    import email_service
    for name in ("send_proposal_funded", "send_report_received", "send_proposal_approved"):
        monkeypatch.setattr(email_service, name, lambda **kw: True)


def _appeal(db, title="Winter blankets"):
    p = FundraisingProject(title=title, slug="appeal-%s" % title.lower().replace(" ", "-"),
                           short_description="s", goal_cents=100000, status="active")
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _code(db, record):
    """"P7": the record's project number, read back from the database."""
    db.refresh(record)
    assert record.project_no is not None
    return code_for(record.project_no)


def _path(drive, file_id):
    """"1. Projects/P1 — Water well" for a folder, from the root."""
    names = [drive.files[file_id]["name"]]
    parent = drive.files[file_id]["parents"][0]
    while parent in drive.files:
        names.append(drive.files[parent]["name"])
        parent = drive.files[parent]["parents"][0]
    assert parent == ROOT
    return "/".join(reversed(names))


def _legacy_project(db, drive, name="Water well"):
    """A project foldered the old way: "Project N — name" in the root."""
    d = _dossier(db, project_name=name)
    top = drive.create_folder("Project %d — %s" % (d.id, name), ROOT)["id"]
    d.drive_folder_id = top
    d.drive_media_folder_id = drive.create_folder("Photos & videos", top)["id"]
    d.drive_reports_folder_id = drive.create_folder("Reports", top)["id"]
    d.drive_agreement_folder_id = drive.create_folder("Agreement", top)["id"]
    db.commit()
    db.refresh(d)
    return d


def _legacy_appeal(db, drive, title="Winter blankets"):
    p = _appeal(db, title)
    top = drive.create_folder("Fundraising %d — %s" % (p.id, title), ROOT)["id"]
    p.drive_folder_id = top
    p.drive_media_folder_id = drive.create_folder("Photos & videos", top)["id"]
    db.commit()
    db.refresh(p)
    return p


def _legacy_website(db, drive):
    """The website tree as site_media_store made it before: "Website" in the root."""
    top = drive.create_folder("Website", ROOT)["id"]
    gallery = drive.create_folder("Gallery", top)["id"]
    db.add(DrivePath(path="Website", folder_id=top))
    db.add(DrivePath(path="Website/Gallery", folder_id=gallery))
    db.commit()
    return top, gallery


def _events(caplog, name):
    return [getattr(r, "_logfmt_fields", {}) for r in caplog.records
            if getattr(r, "_logfmt_fields", {}).get("event") == name]


# ── Codes and names ───────────────────────────────────────────────────

def test_codes_are_p_and_the_number_without_padding():
    assert code_for(7) == "P7"
    assert code_for(12345) == "P12345"
    assert code_for(None) is None
    assert project_codes.project_code(None) is None


def test_folder_label_is_code_dash_name_with_whitespace_normalised():
    assert drive_folders.folder_label("P7", "  Water   well,\n Khan\tYounis ") == \
        "P7 — Water well, Khan Younis"
    assert drive_folders.folder_label("P3", None) == "P3"
    assert drive_folders.folder_label("P3", "   ") == "P3"


@pytest.mark.parametrize("raw,clean", [
    ("Gaza/Rafah", "Gaza-Rafah"),
    ("North\\South", "North-South"),
    ("Phase 1: wells", "Phase 1- wells"),
    ("A|B", "A-B"),
    ('The "best" well?', "The best well"),
    ("<Urgent> blankets*", "Urgent blankets"),
    ("Trailing dots...", "Trailing dots"),
    ("a // b", "a - b"),
    ("bell\x07 tab", "bell tab"),
])
def test_characters_sync_clients_refuse_are_replaced_or_removed(raw, clean):
    assert drive_folders.clean_name(raw) == clean
    label = drive_folders.folder_label("P1", raw)
    assert not set('/\\:*?"<>|') & set(label)


def test_long_names_are_cut_to_the_limit_without_a_dangling_separator():
    label = drive_folders.folder_label("P7", "x" * 300)
    assert len(label) == drive_folders.MAX_NAME_LENGTH == 120
    assert label.startswith("P7 — xxx")
    cut_at_separator = drive_folders.folder_label("P7", " ".join(["word"] * 40))
    assert not cut_at_separator.endswith((" ", "—", "-"))


def test_folder_names_come_from_the_rows(db_session):
    d = _dossier(db_session, project_name="Water: well")
    appeal = _appeal(db_session, "Winter / blankets")
    d.project_no, appeal.project_no = 7, 3
    db_session.commit()
    assert drive_folders.project_folder_name(d, "Water: well") == "P7 — Water- well"
    assert drive_folders.fundraising_folder_name(appeal) == "P3 — Winter - blankets"


def test_a_drive_title_overrides_the_site_name(db_session):
    d = _dossier(db_session, project_name="Water well")
    appeal = _appeal(db_session, "Wrap Gaza in Warmth")
    d.project_no, appeal.project_no = 6, 9
    d.drive_title = "Gaza, Al-Mawasi — Rice and potatoes distribution (Sep 2026)"
    appeal.drive_title = "Gaza — Winter blankets appeal (Wrap Gaza in Warmth)"
    db_session.commit()
    assert drive_folders.project_folder_name(d, "Water well") == \
        "P6 — Gaza, Al-Mawasi — Rice and potatoes distribution (Sep 2026)"
    assert drive_folders.fundraising_folder_name(appeal) == \
        "P9 — Gaza — Winter blankets appeal (Wrap Gaza in Warmth)"
    appeal.drive_title = None
    assert drive_folders.fundraising_folder_name(appeal) == "P9 — Wrap Gaza in Warmth"


def test_a_folder_name_without_a_number_is_just_the_name(db_session):
    d = _dossier(db_session, project_name="Water well")
    assert d.project_no is None
    assert drive_folders.project_folder_name(d, "Water well") == "Water well"


# ── New folders land in place ─────────────────────────────────────────

def test_a_new_project_is_created_under_partner_projects(db_session, drive):
    d = _dossier(db_session)
    drive_folders.ensure_project_folders(db_session, d)
    code = _code(db_session, d)
    assert _path(drive, d.drive_folder_id) == "1. Projects/%s — Water well" % code
    assert drive.files[d.drive_agreement_folder_id]["name"] == "1. Agreement"
    assert drive.files[d.drive_reports_folder_id]["name"] == "2. Reports"
    assert drive.files[d.drive_media_folder_id]["name"] == "3. Photos & videos"

    report = ProposalReport(proposal_id=d.id, report_no=1, narrative="n")
    db_session.add(report)
    db_session.commit()
    folder = drive_folders.ensure_report_folder(db_session, d, report)
    assert _path(drive, folder) == "1. Projects/%s — Water well/2. Reports/Report 1" % code


def test_a_new_appeal_gets_the_same_three_subfolders(db_session, drive):
    appeal = _appeal(db_session)
    drive_folders.ensure_fundraising_folders(db_session, appeal)
    folder = "1. Projects/%s — Winter blankets" % _code(db_session, appeal)
    assert _path(drive, appeal.drive_agreement_folder_id) == folder + "/1. Agreement"
    assert _path(drive, appeal.drive_reports_folder_id) == folder + "/2. Reports"
    assert _path(drive, appeal.drive_media_folder_id) == folder + "/3. Photos & videos"


def test_category_folders_are_created_once_and_remembered(db_session, drive):
    first, second = _dossier(db_session), _dossier(db_session, project_name="School")
    drive_folders.ensure_project_folders(db_session, first)
    drive_folders.ensure_project_folders(db_session, second)
    assert (drive.files[first.drive_folder_id]["parents"]
            == drive.files[second.drive_folder_id]["parents"])
    categories = [f for f in drive.in_folder(ROOT) if f["mimeType"] == FOLDER]
    assert [f["name"] for f in categories] == ["1. Projects"]
    row = db_session.query(DrivePath).filter_by(path=drive_folders.PROJECTS_KEY).one()
    assert row.folder_id == categories[0]["id"]


def test_a_category_folder_already_in_drive_is_reused(db_session, drive):
    existing = drive.create_folder("1. Projects", ROOT)["id"]
    d = _dossier(db_session)
    drive_folders.ensure_project_folders(db_session, d)
    assert drive.files[d.drive_folder_id]["parents"] == [existing]


def test_new_folders_need_no_reorganising(db_session, drive):
    drive_folders.ensure_project_folders(db_session, _dossier(db_session))
    drive_folders.ensure_fundraising_folders(db_session, _appeal(db_session))
    site_media_store.folder_for(db_session, "Gallery")
    drive.updates.clear()
    assert drive_folders.reorganise(db_session) == 0
    assert drive.updates == []


def test_new_website_media_goes_under_3_website(db_session, drive):
    folder = site_media_store.folder_for(db_session, "Slideshow")
    assert _path(drive, folder) == "2. Website/Slideshow"


# ── Reorganising existing folders ─────────────────────────────────────

def test_existing_folders_are_moved_and_renamed_by_id(db_session, drive, caplog):
    d = _legacy_project(db_session, drive)
    report = ProposalReport(proposal_id=d.id, report_no=1, narrative="n")
    db_session.add(report)
    db_session.commit()
    report_folder = drive.create_folder("Report 1", d.drive_reports_folder_id)["id"]
    report.drive_folder_id = report_folder
    db_session.commit()
    appeal = _legacy_appeal(db_session, drive)
    website, gallery = _legacy_website(db_session, drive)
    ids = (d.drive_folder_id, d.drive_media_folder_id, appeal.drive_folder_id)

    with caplog.at_level(logging.INFO, logger="drive_folders"):
        assert drive_folders.reorganise(db_session) == 3

    db_session.refresh(d)
    db_session.refresh(appeal)
    assert (d.drive_folder_id, d.drive_media_folder_id, appeal.drive_folder_id) == ids
    project = "1. Projects/%s — Water well" % _code(db_session, d)
    assert _path(drive, d.drive_folder_id) == project
    assert _path(drive, d.drive_agreement_folder_id) == project + "/1. Agreement"
    assert _path(drive, d.drive_reports_folder_id) == project + "/2. Reports"
    assert _path(drive, d.drive_media_folder_id) == project + "/3. Photos & videos"
    assert _path(drive, report_folder) == project + "/2. Reports/Report 1"
    folder = "1. Projects/%s — Winter blankets" % _code(db_session, appeal)
    assert _path(drive, appeal.drive_media_folder_id) == folder + "/3. Photos & videos"
    assert _path(drive, appeal.drive_agreement_folder_id) == folder + "/1. Agreement"
    assert _path(drive, appeal.drive_reports_folder_id) == folder + "/2. Reports"
    assert _path(drive, gallery) == "2. Website/Gallery"
    assert drive.files[website]["parents"] == [ROOT]
    top_level = sorted(f["name"] for f in drive.in_folder(ROOT))
    assert top_level == ["1. Projects", "2. Website"]

    moved = _events(caplog, ev.DRIVE_FOLDER_MOVED)
    assert {(e["folder"], e.get("code")) for e in moved} == {
        ("project", _code(db_session, d)), ("fundraising", _code(db_session, appeal))}
    renamed = _events(caplog, ev.DRIVE_FOLDER_RENAMED)
    assert [e["folder"] for e in renamed] == ["website"]


def test_website_media_keeps_landing_in_the_moved_tree(db_session, drive):
    website, gallery = _legacy_website(db_session, drive)
    drive_folders.reorganise(db_session)
    assert site_media_store.folder_for(db_session, "Gallery") == gallery
    new_section = site_media_store.folder_for(db_session, "Events")
    assert drive.files[new_section]["parents"] == [website]
    assert _path(drive, new_section) == "2. Website/Events"


def test_a_second_pass_touches_nothing(db_session, drive):
    _legacy_project(db_session, drive)
    _legacy_appeal(db_session, drive)
    _legacy_website(db_session, drive)
    drive_folders.reorganise(db_session)
    drive.updates.clear()
    reads = []
    original = drive.get_file
    drive.get_file = lambda fid: reads.append(fid) or original(fid)
    assert drive_folders.reorganise(db_session) == 0
    assert drive.updates == [] and reads == []


def test_a_renamed_appeal_is_renamed_in_drive_and_nothing_else(db_session, drive, caplog):
    d = _legacy_project(db_session, drive)
    appeal = _legacy_appeal(db_session, drive)
    drive_folders.reorganise(db_session)
    drive.updates.clear()

    appeal.title = "Winter blankets 2027"
    db_session.commit()
    with caplog.at_level(logging.INFO, logger="drive_folders"):
        assert drive_folders.reorganise(db_session) == 1
    # The appeal's folder, then its subfolders' names re-applied (as a
    # project's are); nothing outside the appeal.
    assert drive.updates == [appeal.drive_folder_id, appeal.drive_agreement_folder_id,
                             appeal.drive_reports_folder_id, appeal.drive_media_folder_id]
    assert drive.files[appeal.drive_folder_id]["name"] == \
        "%s — Winter blankets 2027" % _code(db_session, appeal)
    assert drive.files[d.drive_folder_id]["name"] == "%s — Water well" % _code(db_session, d)
    (event,) = _events(caplog, ev.DRIVE_FOLDER_RENAMED)
    assert event["folder"] == "fundraising" and event["moved"] is False


def test_a_renamed_project_is_renamed_in_drive(db_session, drive):
    d = _legacy_project(db_session, drive)
    drive_folders.reorganise(db_session)
    from models import ProposalVersion
    version = db_session.query(ProposalVersion).filter_by(id=d.current_version_id).one()
    version.project_name = "Water well, phase 2"
    db_session.commit()
    drive.updates.clear()
    assert drive_folders.reorganise(db_session) == 1
    assert drive.files[d.drive_folder_id]["name"] == \
        "%s — Water well, phase 2" % _code(db_session, d)
    assert drive.updates[0] == d.drive_folder_id
    assert _path(drive, d.drive_folder_id).startswith("1. Projects/")


def test_a_failing_folder_is_logged_skipped_and_retried(db_session, drive, caplog):
    broken = _legacy_project(db_session, drive, name="Broken")
    fine = _legacy_project(db_session, drive, name="Fine")
    drive.fail_update_ids.add(broken.drive_folder_id)

    with caplog.at_level(logging.INFO, logger="drive_folders"):
        assert drive_folders.reorganise(db_session) == 1       # never raises
    db_session.refresh(broken)
    db_session.refresh(fine)
    assert broken.drive_folder_applied is None
    assert fine.drive_folder_applied is not None
    assert _path(drive, fine.drive_folder_id).startswith("1. Projects/")
    (failed,) = _events(caplog, ev.DRIVE_SYNC_FAILED)
    assert failed["proposal_id"] == broken.id and failed["reason"] == ev.REASON_DRIVE_ERROR

    drive.fail_update_ids.clear()
    assert drive_folders.reorganise(db_session) == 1
    assert _path(drive, broken.drive_folder_id) == \
        "1. Projects/%s — Broken" % _code(db_session, broken)


def test_a_folder_gone_from_drive_does_not_stop_the_pass(db_session, drive):
    gone = _legacy_project(db_session, drive, name="Gone")
    del drive.files[gone.drive_folder_id]
    appeal = _legacy_appeal(db_session, drive)
    assert drive_folders.reorganise(db_session) == 1
    assert _path(drive, appeal.drive_folder_id).startswith("1. Projects/")


def test_the_pass_is_bounded_and_continues_next_time(db_session, drive):
    projects = [_legacy_project(db_session, drive, name="P%d" % i) for i in range(3)]
    assert drive_folders.reorganise(db_session, limit=2) == 2
    assert drive_folders.reorganise(db_session, limit=2) == 1
    for d in projects:
        db_session.refresh(d)
        assert _path(drive, d.drive_folder_id).startswith("1. Projects/")
    assert drive_folders.reorganise(db_session, limit=2) == 0


def test_folders_that_keep_failing_do_not_starve_the_others(db_session, drive):
    stuck = [_legacy_project(db_session, drive, name="Stuck%d" % i) for i in range(2)]
    later = _legacy_project(db_session, drive, name="Later")
    for d in stuck:
        drive.fail_update_ids.add(d.drive_folder_id)
    drive_folders.reorganise(db_session, limit=2)      # both stuck ones fail
    drive_folders.reorganise(db_session, limit=2)      # the cursor moves past them
    db_session.refresh(later)
    assert later.drive_folder_applied is not None


def test_a_category_folder_that_cannot_be_created_is_logged_not_raised(db_session, drive, caplog):
    _legacy_project(db_session, drive)

    def refuse(*a, **kw):
        raise drive_client.DriveError("quota", status=403)

    drive.create_folder = refuse
    with caplog.at_level(logging.INFO, logger="drive_folders"):
        assert drive_folders.reorganise(db_session) == 0
    assert _events(caplog, ev.DRIVE_SYNC_FAILED)


def test_the_worker_pass_runs_the_reorganisation(db_session, drive):
    d = _legacy_project(db_session, drive)
    d.status = "approved"
    db_session.commit()
    counts = drive_mirror.run_pass(db_session)
    assert counts["reorganised"] == 1
    assert _path(drive, d.drive_folder_id) == "1. Projects/%s — Water well" % _code(db_session, d)


def test_nothing_happens_without_drive(db_session):
    drive_client.set_client_for_tests(None)
    try:
        assert drive_folders.reorganise(db_session) == 0
    finally:
        drive_client.reset_for_tests()


# ── Codes in the admin API ────────────────────────────────────────────

def test_admin_proposals_carry_their_code(client, auth_headers, db_session):
    d = _dossier(db_session)
    d.project_no = 7
    pending = _dossier(db_session, status="submitted", project_name="Not yet")
    db_session.commit()
    items = client.get("/api/project-proposals/", headers=auth_headers).json()["items"]
    by_id = {i["id"]: i for i in items}
    assert by_id[d.id]["code"] == "P7"
    assert by_id[pending.id]["code"] is None               # not approved: no number
    detail = client.get("/api/project-proposals/%d" % d.id, headers=auth_headers).json()
    assert detail["code"] == "P7" and detail["id"] == d.id


def test_admin_fundraising_projects_carry_their_code(client, auth_headers, db_session):
    appeal = _appeal(db_session)
    appeal.project_no = 3
    db_session.commit()
    listed = client.get("/api/fundraising-projects/admin/list", headers=auth_headers).json()
    assert listed[0]["code"] == "P3"
    one = client.get("/api/fundraising-projects/%d" % appeal.id, headers=auth_headers).json()
    assert one["code"] == "P3" and one["title"] == "Winter blankets"


def test_media_library_folders_carry_their_code(client, auth_headers, db_session):
    d = _dossier(db_session)
    appeal = _appeal(db_session)
    d.project_no, appeal.project_no = 4, 5
    db_session.commit()
    folders = client.get("/api/media-library/projects", headers=auth_headers).json()["projects"]
    by_id = {f["folder_id"]: f for f in folders}
    assert by_id[str(d.id)]["code"] == "P4"
    assert by_id["f%d" % appeal.id]["code"] == "P5"
    assert by_id[str(d.id)]["kind"] == "proposal"          # existing fields untouched


# ── Layout 2 → 3: both kinds into one "1. Projects" ───────────────────

def _layout_2(db, drive):
    """The morning's layout: one category folder per kind, recorded in drive_paths."""
    partner = drive.create_folder("1. Partner projects", ROOT)["id"]
    appeals = drive.create_folder("2. Donation appeals", ROOT)["id"]
    db.add(DrivePath(path=drive_folders.PARTNER_PROJECTS_KEY, folder_id=partner))
    db.add(DrivePath(path=drive_folders.DONATION_APPEALS_KEY, folder_id=appeals))
    db.commit()
    d = _dossier(db)
    d.drive_folder_id = drive.create_folder("P-%04d — Water well" % d.id, partner)["id"]
    appeal = _appeal(db)
    appeal.drive_folder_id = drive.create_folder("A-%04d — Winter blankets" % appeal.id, appeals)["id"]
    appeal.drive_media_folder_id = drive.create_folder("Photos & videos", appeal.drive_folder_id)["id"]
    db.commit()
    return partner, appeals, d, appeal


def test_both_kinds_move_into_one_projects_folder_and_the_old_ones_are_trashed(db_session, drive):
    partner, appeals, d, appeal = _layout_2(db_session, drive)

    drive_folders.reorganise(db_session)

    assert _path(drive, d.drive_folder_id) == "1. Projects/%s — Water well" % _code(db_session, d)
    assert _path(drive, appeal.drive_folder_id) == \
        "1. Projects/%s — Winter blankets" % _code(db_session, appeal)
    assert drive.files[partner]["trashed"] and drive.files[appeals]["trashed"]
    assert db_session.query(DrivePath).filter(DrivePath.path.in_(
        [drive_folders.PARTNER_PROJECTS_KEY, drive_folders.DONATION_APPEALS_KEY])).count() == 0
    top = sorted(f["name"] for f in drive.in_folder(ROOT) if f["mimeType"] == FOLDER and not f["trashed"])
    assert top == ["1. Projects", "2. Website"]


def test_an_old_category_folder_with_something_left_in_it_is_kept(db_session, drive):
    partner, appeals, d, appeal = _layout_2(db_session, drive)
    drive.create_folder("Notes from the field", partner)     # staff put something there by hand

    drive_folders.reorganise(db_session)

    assert not drive.files[partner]["trashed"]
    assert drive.files[appeals]["trashed"]
    assert db_session.query(DrivePath).filter_by(path=drive_folders.PARTNER_PROJECTS_KEY).count() == 1


def test_old_category_folders_wait_until_every_project_has_moved(db_session, drive, monkeypatch):
    partner, appeals, d, appeal = _layout_2(db_session, drive)
    monkeypatch.setattr(drive_folders, "REORGANISE_PER_PASS", 0)

    drive_folders.reorganise(db_session, limit=0)

    assert not drive.files[partner]["trashed"] and not drive.files[appeals]["trashed"]


# ── Layout 3 → 4: one project number, and appeals get three subfolders ──

def test_layout_3_folders_are_renamed_to_the_project_number_by_id(db_session, drive):
    """"P-0001 — …" and "A-0001 — …/Photos & videos" in "1. Projects" become
    "P<n> — <drive title>" with an appeal's three numbered subfolders; the
    ids stay, nothing is trashed."""
    projects = drive.create_folder("1. Projects", ROOT)["id"]
    d = _dossier(db_session)
    d.drive_folder_id = drive.create_folder("P-%04d — Water well" % d.id, projects)["id"]
    for column, name in (("drive_agreement_folder_id", "1. Agreement"),
                         ("drive_reports_folder_id", "2. Reports"),
                         ("drive_media_folder_id", "3. Photos & videos")):
        setattr(d, column, drive.create_folder(name, d.drive_folder_id)["id"])
    appeal = _appeal(db_session)
    appeal.drive_folder_id = drive.create_folder("A-%04d — Winter blankets" % appeal.id, projects)["id"]
    media = drive.create_folder("Photos & videos", appeal.drive_folder_id)["id"]
    appeal.drive_media_folder_id = media
    appeal.drive_title = "Gaza — Winter blankets appeal"
    d.project_no, appeal.project_no = 8, 9          # as migration 54 numbers them
    d.drive_folder_applied = appeal.drive_folder_applied = "layout-3-signature"
    db_session.commit()
    before = {fid for fid, f in drive.files.items() if not f.get("trashed")}

    drive_folders.reorganise(db_session)

    db_session.refresh(d)
    db_session.refresh(appeal)
    assert _path(drive, d.drive_folder_id) == "1. Projects/P8 — Water well"
    folder = "1. Projects/P9 — Gaza — Winter blankets appeal"
    assert appeal.drive_media_folder_id == media
    assert _path(drive, media) == folder + "/3. Photos & videos"
    assert _path(drive, appeal.drive_agreement_folder_id) == folder + "/1. Agreement"
    assert _path(drive, appeal.drive_reports_folder_id) == folder + "/2. Reports"
    assert not any(f.get("trashed") for fid, f in drive.files.items() if fid in before)
    drive.updates.clear()
    assert drive_folders.reorganise(db_session) == 0 and drive.updates == []


def test_a_folder_linked_by_migration_54_is_put_in_place_on_the_next_pass(db_session, drive):
    """Appeals 3 and 6: folders made by hand, linked with all four ids and no
    signature. The pass renames them in place and creates nothing new."""
    projects = drive.create_folder("1. Projects", ROOT)["id"]
    appeal = _appeal(db_session, "Fresh vegetables")
    appeal.drive_folder_id = drive.create_folder("P3 — Gaza — Fresh vegetables", projects)["id"]
    for column, name in (("drive_agreement_folder_id", "1. Agreement"),
                         ("drive_reports_folder_id", "2. Reports"),
                         ("drive_media_folder_id", "3. Photos & videos")):
        setattr(appeal, column, drive.create_folder(name, appeal.drive_folder_id)["id"])
    appeal.project_no = 3
    appeal.drive_title = "Gaza — Fresh vegetables for 100 families (June 2026)"
    db_session.commit()
    inside = sorted(f["id"] for f in drive.in_folder(appeal.drive_folder_id))

    assert drive_folders.reorganise(db_session) == 1

    assert sorted(f["id"] for f in drive.in_folder(appeal.drive_folder_id)) == inside
    assert [f["id"] for f in drive.in_folder(projects)] == [appeal.drive_folder_id]
    assert drive.files[appeal.drive_folder_id]["name"] == \
        "P3 — Gaza — Fresh vegetables for 100 families (June 2026)"
    assert drive.files[appeal.drive_folder_id]["parents"] == [projects]


def test_a_project_with_a_folder_and_no_number_is_numbered_before_it_is_renamed(db_session, drive):
    d = _legacy_project(db_session, drive)
    assert d.project_no is None
    drive_folders.reorganise(db_session)
    db_session.refresh(d)
    assert d.project_no == 1
    assert drive.files[d.drive_folder_id]["name"] == "P1 — Water well"


def test_an_appeal_adopts_subfolders_already_in_its_folder(db_session, drive):
    """Folders made by hand ("1. Agreement", "2. Reports") are reused, never doubled."""
    appeal = _appeal(db_session)
    appeal.drive_folder_id = drive.create_folder("P1 — Meat", ROOT)["id"]
    agreement = drive.create_folder("1. Agreement", appeal.drive_folder_id)["id"]
    reports = drive.create_folder("2. Reports", appeal.drive_folder_id)["id"]
    db_session.commit()

    drive_folders.ensure_fundraising_folders(db_session, appeal)

    assert appeal.drive_agreement_folder_id == agreement
    assert appeal.drive_reports_folder_id == reports
    names = sorted(f["name"] for f in drive.in_folder(appeal.drive_folder_id) if f["mimeType"] == FOLDER)
    assert names == ["1. Agreement", "2. Reports", "3. Photos & videos"]
