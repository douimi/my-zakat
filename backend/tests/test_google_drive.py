"""Google Drive project folders and the portal's resumable uploads.

Drive itself is replaced by FakeDrive, which keeps folders, files and upload
sessions in memory and answers like the v3 API does for the calls the site
makes: a resumable session acknowledges a contiguous prefix and creates the
file when the last byte arrives, ignores a chunk that does not start where it
stands, and can be told to fail once or to drop a session.

See docs/superpowers/specs/2026-12-08-google-drive-project-folders-design.md.
"""
import hashlib
import itertools
from datetime import datetime, timedelta

import pytest

import drive_client
import drive_folders
import drive_mirror
import drive_uploads
import proposal_service as svc
from auth_utils import create_portal_token
from drive_client import DriveSessionGone
from tests.drive_fake import FakeDrive
from models import (
    DriveUpload, MediaAsset, ProjectProposal, ProposalAgreement, ProposalReportAttachment,
    ProposalVersion,
)

APPLICANT = "team@example.com"
GRANULE = drive_client.CHUNK_GRANULE
PNG_HEAD = (b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR"
            + b"\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00")


# ── Fixtures ──────────────────────────────────────────────────────────

@pytest.fixture
def drive(monkeypatch):
    fake = FakeDrive()
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", "shared-drive")
    drive_client.set_client_for_tests(fake)
    yield fake
    drive_client.reset_for_tests()


@pytest.fixture
def drive_off():
    drive_client.set_client_for_tests(None)
    yield
    drive_client.reset_for_tests()


@pytest.fixture(autouse=True)
def _quiet_email(monkeypatch):
    import email_service
    for name in ("send_proposal_funded", "send_report_received", "send_proposal_approved"):
        monkeypatch.setattr(email_service, name, lambda **kw: True)


@pytest.fixture(autouse=True)
def _fake_s3(monkeypatch):
    import s3_service
    store = {}
    monkeypatch.setattr(s3_service, "upload_file",
                        lambda content, key, **kw: store.__setitem__(key, content) or key)
    monkeypatch.setattr(s3_service, "download_file", lambda key: store.get(key))
    return store


@pytest.fixture
def portal_headers():
    return {"Authorization": "Bearer %s" % create_portal_token(APPLICANT)}


def _dossier(db, status="approved", project_name="Water well"):
    d = ProjectProposal(email=APPLICANT, full_name="Team Lead", status=status)
    db.add(d)
    db.flush()
    v = ProposalVersion(
        proposal_id=d.id, version_no=1, full_name="Team Lead", national_id="X",
        date_of_birth_year=1990, place_of_residence="Gaza", mobile_number="+970",
        email=APPLICANT, educational_level="BSc", project_name=project_name,
        project_description="d", problem_solved="p", target_beneficiaries="t",
        community_impact="c", expected_impact="e", implementation_steps="s",
        implementation_location="l", required_materials="m", expected_duration="w",
        continuity_plan="c", feasibility="f", expected_challenges="x",
        number_of_beneficiaries=10, cost_per_unit_usd=10.0, unit_type="family",
        additional_expenses_usd=0.0, total_amount_usd=100.0)
    db.add(v)
    db.flush()
    d.current_version_id = v.id
    db.commit()
    db.refresh(d)
    return d


@pytest.fixture
def reporting(db_session):
    """A funded project whose first report is awaiting review."""
    d = _dossier(db_session)
    svc.mark_funded(db_session, d, reviewer_id=None)
    report = svc.submit_report(db_session, d, narrative="Dug the well.", submitted_ip=None)
    return d, report


def _open(client, headers, dossier, size, filename="photo.png"):
    return client.post(
        "/api/project-proposals/portal/%d/report/uploads" % dossier.id,
        headers=headers, json={"filename": filename, "size_bytes": size,
                               "content_type": "image/png"})


def _put(client, upload, data, start, total, secret=None):
    end = start + len(data) - 1
    return client.put(
        "/api/drive-uploads/%s" % upload["upload_id"], content=data,
        headers={"X-Upload-Secret": secret or upload["upload_secret"],
                 "Content-Range": "bytes %d-%d/%d" % (start, end, total)})


def _png(size):
    return PNG_HEAD + b"\x01" * (size - len(PNG_HEAD))


# ── Mode ──────────────────────────────────────────────────────────────

def test_mode_is_legacy_without_drive(client, drive_off):
    assert client.get("/api/drive-uploads/mode").json() == {"mode": "legacy"}


def test_mode_is_drive_when_configured(client, drive):
    body = client.get("/api/drive-uploads/mode").json()
    assert body["mode"] == "drive"
    assert body["chunk_bytes"] % GRANULE == 0


# ── Folders ───────────────────────────────────────────────────────────

def test_project_folders_are_created_once(db_session, drive):
    d = _dossier(db_session)
    drive_folders.ensure_project_folders(db_session, d)
    first = (d.drive_folder_id, d.drive_media_folder_id,
             d.drive_reports_folder_id, d.drive_agreement_folder_id)
    assert all(first)
    db_session.refresh(d)
    assert drive.files[d.drive_folder_id]["name"] == "P%d — Water well" % d.project_no
    category = drive.files[d.drive_folder_id]["parents"][0]
    assert drive.files[category]["name"] == "1. Projects"
    assert drive.files[category]["parents"] == ["shared-drive"]
    names = sorted(f["name"] for f in drive.in_folder(d.drive_folder_id))
    assert names == ["1. Agreement", "2. Reports", "3. Photos & videos"]

    drive_folders.ensure_project_folders(db_session, d)
    assert (d.drive_folder_id, d.drive_media_folder_id,
            d.drive_reports_folder_id, d.drive_agreement_folder_id) == first
    assert len(drive.files) == 5        # the category folder, the project and its three


def test_only_a_missing_subfolder_is_recreated(db_session, drive):
    d = _dossier(db_session)
    drive_folders.ensure_project_folders(db_session, d)
    project, agreement = d.drive_folder_id, d.drive_agreement_folder_id
    d.drive_agreement_folder_id = None
    db_session.commit()
    drive_folders.ensure_project_folders(db_session, d)
    assert d.drive_folder_id == project
    # The forgotten subfolder is still in Drive: it is adopted again, not doubled.
    assert d.drive_agreement_folder_id == agreement
    assert len(drive.files) == 5


def test_provisioning_skips_projects_not_yet_approved(db_session, drive):
    pending = _dossier(db_session, status="submitted")
    approved = _dossier(db_session, status="approved")
    drive_folders.provision_missing(db_session)
    db_session.refresh(pending)
    db_session.refresh(approved)
    assert pending.drive_folder_id is None
    assert approved.drive_folder_id


def test_approval_schedules_the_folders(client, auth_headers, db_session, drive, monkeypatch):
    scheduled = []
    monkeypatch.setattr(drive_folders, "provision_after_approval", scheduled.append)
    d = _dossier(db_session, status="under_review")
    r = client.patch("/api/project-proposals/%d/status" % d.id, headers=auth_headers,
                     json={"status": "approved"})
    assert r.status_code == 200, r.text
    assert scheduled == [d.id]


def test_provisioning_does_nothing_without_drive(db_session, drive_off):
    d = _dossier(db_session)
    assert drive_mirror.run_pass(db_session) == {}
    db_session.refresh(d)
    assert d.drive_folder_id is None


# ── Resumable uploads ─────────────────────────────────────────────────

def test_a_file_arrives_in_chunks_and_becomes_an_attachment(
        client, db_session, drive, reporting, portal_headers):
    d, report = reporting
    data = _png(2 * GRANULE + 1000)
    upload = _open(client, portal_headers, d, len(data)).json()
    assert upload["status"] == "open" and upload["upload_secret"]
    assert "session_uri" not in upload

    r = _put(client, upload, data[:GRANULE], 0, len(data))
    assert r.status_code == 200, r.text
    assert r.json()["bytes_received"] == GRANULE
    r = _put(client, upload, data[GRANULE:2 * GRANULE], GRANULE, len(data))
    assert r.json()["bytes_received"] == 2 * GRANULE
    r = _put(client, upload, data[2 * GRANULE:], 2 * GRANULE, len(data))
    body = r.json()
    assert body["status"] == "complete", body
    assert body["attachment"]["kind"] == "image"
    assert body["attachment"]["content_type"] == "image/png"

    att = db_session.query(ProposalReportAttachment).filter_by(report_id=report.id).one()
    assert att.object_key is None and att.drive_file_id
    assert drive.files[att.drive_file_id]["data"] == data
    db_session.refresh(report)
    assert drive.files[att.drive_file_id]["parents"] == [report.drive_folder_id]
    assert drive.files[report.drive_folder_id]["name"] == "Report 1"

    # The team and the admins read it back from Drive.
    got = client.get("/api/project-proposals/portal/%d/report/attachments/%d" % (d.id, att.id),
                     headers=portal_headers)
    assert got.status_code == 200 and got.content == data


def test_admins_download_a_drive_attachment(client, auth_headers, db_session, drive,
                                            reporting, portal_headers):
    d, report = reporting
    data = _png(1000)
    upload = _open(client, portal_headers, d, len(data)).json()
    _put(client, upload, data, 0, len(data))
    att = db_session.query(ProposalReportAttachment).filter_by(report_id=report.id).one()
    r = client.get("/api/project-proposals/%d/reports/%d/attachments/%d" % (d.id, report.id, att.id),
                   headers=auth_headers)
    assert r.status_code == 200 and r.content == data


def test_chunks_need_only_the_upload_secret(client, drive, reporting, portal_headers):
    """A portal sign-in lapses after 30 minutes; the upload must not."""
    d, _ = reporting
    data = _png(1000)
    upload = _open(client, portal_headers, d, len(data)).json()
    r = _put(client, upload, data, 0, len(data))   # no Authorization header at all
    assert r.json()["status"] == "complete"


def test_a_wrong_secret_finds_nothing(client, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(1000)
    upload = _open(client, portal_headers, d, len(data)).json()
    assert _put(client, upload, data, 0, len(data), secret="guess").status_code == 404
    r = client.get("/api/drive-uploads/%s" % upload["upload_id"],
                   headers={"X-Upload-Secret": "guess"})
    assert r.status_code == 404


def test_the_first_chunk_is_type_checked_before_reaching_drive(
        client, db_session, drive, reporting, portal_headers):
    d, _ = reporting
    data = b"MZ this is a windows program" + b"\x00" * (GRANULE * 2)
    upload = _open(client, portal_headers, d, len(data), filename="setup.exe").json()
    r = _put(client, upload, data[:GRANULE], 0, len(data))
    assert r.status_code == 400
    assert r.json()["status"] == "rejected"
    assert drive.chunk_calls == 0
    # Closed: further chunks are refused.
    assert _put(client, upload, data[:GRANULE], 0, len(data)).status_code == 409


def test_a_chunk_at_the_wrong_offset_is_told_where_to_resume(
        client, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(3 * GRANULE)
    upload = _open(client, portal_headers, d, len(data)).json()
    _put(client, upload, data[:GRANULE], 0, len(data))
    r = _put(client, upload, data[2 * GRANULE:], 2 * GRANULE, len(data))
    assert r.status_code == 409
    assert r.json()["bytes_received"] == GRANULE


def test_a_lost_answer_is_reconciled_with_drive(client, db_session, drive, reporting,
                                                portal_headers):
    """The chunk reached Drive but its answer never reached the phone: the phone
    resends it, and is answered with the offset Drive actually holds."""
    d, _ = reporting
    data = _png(2 * GRANULE + 10)
    upload = _open(client, portal_headers, d, len(data)).json()
    row = db_session.query(DriveUpload).filter_by(id=upload["upload_id"]).one()
    drive.upload_chunk(row.session_uri, data[:GRANULE], 0, len(data))   # behind our back

    r = _put(client, upload, data[:GRANULE], 0, len(data))
    assert r.status_code == 200
    assert r.json()["bytes_received"] == GRANULE
    r = _put(client, upload, data[GRANULE:2 * GRANULE], GRANULE, len(data))
    assert r.status_code == 200 and r.json()["bytes_received"] == 2 * GRANULE


def test_our_record_lagging_drive_is_reconciled(client, db_session, drive, reporting,
                                               portal_headers):
    """Drive holds more than we recorded and the phone knows it (it saw the
    answer we failed to save): the chunk is accepted after asking Drive."""
    d, _ = reporting
    data = _png(2 * GRANULE + 10)
    upload = _open(client, portal_headers, d, len(data)).json()
    row = db_session.query(DriveUpload).filter_by(id=upload["upload_id"]).one()
    drive.upload_chunk(row.session_uri, data[:GRANULE], 0, len(data))   # behind our back

    r = _put(client, upload, data[GRANULE:2 * GRANULE], GRANULE, len(data))
    assert r.status_code == 200, r.text
    assert r.json()["bytes_received"] == 2 * GRANULE


def test_status_tells_a_reloaded_page_where_to_resume(client, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(2 * GRANULE + 10)
    upload = _open(client, portal_headers, d, len(data)).json()
    _put(client, upload, data[:GRANULE], 0, len(data))
    r = client.get("/api/drive-uploads/%s" % upload["upload_id"],
                   headers={"X-Upload-Secret": upload["upload_secret"]})
    assert r.status_code == 200
    assert r.json()["bytes_received"] == GRANULE


def test_a_drive_hiccup_can_be_retried(client, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(1000)
    upload = _open(client, portal_headers, d, len(data)).json()
    drive.fail_next = 1
    assert _put(client, upload, data, 0, len(data)).status_code == 502
    assert _put(client, upload, data, 0, len(data)).json()["status"] == "complete"


def test_a_lost_session_fails_the_upload(client, db_session, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(2 * GRANULE)
    upload = _open(client, portal_headers, d, len(data)).json()
    row = db_session.query(DriveUpload).filter_by(id=upload["upload_id"]).one()
    drive.sessions[row.session_uri]["gone"] = True
    r = _put(client, upload, data[:GRANULE], 0, len(data))
    assert r.status_code == 410
    assert r.json()["status"] == "failed"


def test_a_resent_last_chunk_is_answered_again(client, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(1000)
    upload = _open(client, portal_headers, d, len(data)).json()
    first = _put(client, upload, data, 0, len(data)).json()
    again = _put(client, upload, data, 0, len(data))
    assert again.status_code == 200
    assert again.json()["attachment"]["id"] == first["attachment"]["id"]


def test_non_final_chunks_must_be_whole_granules(client, drive, reporting, portal_headers):
    d, _ = reporting
    data = _png(2 * GRANULE)
    upload = _open(client, portal_headers, d, len(data)).json()
    assert _put(client, upload, data[:1000], 0, len(data)).status_code == 400


def test_no_size_limit_on_the_drive_path(client, drive, reporting, portal_headers):
    d, _ = reporting
    r = _open(client, portal_headers, d, 50 * 1024 ** 3, filename="film.mp4")
    assert r.status_code == 201, r.text


def test_expired_uploads_are_closed(db_session, client, drive, reporting, portal_headers):
    d, _ = reporting
    upload = _open(client, portal_headers, d, 1000).json()
    row = db_session.query(DriveUpload).filter_by(id=upload["upload_id"]).one()
    row.expires_at = datetime.utcnow() - timedelta(minutes=1)
    db_session.commit()
    assert drive_uploads.expire_stale(db_session) == 1
    db_session.refresh(row)
    assert row.status == "failed" and row.session_uri is None


def test_uploads_need_a_report_awaiting_review(client, db_session, drive, portal_headers):
    d = _dossier(db_session)
    svc.mark_funded(db_session, d, reviewer_id=None)
    assert _open(client, portal_headers, d, 1000).status_code == 409


def test_uploads_need_the_dossier_owner(client, drive, reporting):
    d, _ = reporting
    stranger = {"Authorization": "Bearer %s" % create_portal_token("other@example.com")}
    assert _open(client, stranger, d, 1000).status_code == 404


def test_without_drive_the_portal_is_told_to_use_the_old_path(
        client, drive_off, reporting, portal_headers):
    d, _ = reporting
    assert _open(client, portal_headers, d, 1000).status_code == 503


# ── Media library → Drive ─────────────────────────────────────────────

def _asset(db, project_id, *, key="workspaces/1/a.jpg", original_key="originals/a.jpg"):
    a = MediaAsset(object_key=key, filename="distribution.jpg", media_type="image",
                   content_type="image/jpeg", size_bytes=10, original_key=original_key,
                   original_content_type="image/jpeg", search_text="", status="private",
                   project_id=project_id, tags=[])
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


def test_filed_media_is_copied_into_the_project_folder(db_session, drive, _fake_s3):
    d = _dossier(db_session)
    _fake_s3["originals/a.jpg"] = b"ORIGINAL-WITH-GPS"
    _fake_s3["workspaces/1/a.jpg"] = b"web copy"
    asset = _asset(db_session, d.id)

    counts = drive_mirror.run_pass(db_session)
    assert counts["assets"] == 1
    db_session.refresh(asset)
    db_session.refresh(d)
    assert drive.files[asset.drive_file_id]["data"] == b"ORIGINAL-WITH-GPS"
    assert drive.files[asset.drive_file_id]["parents"] == [d.drive_media_folder_id]
    assert asset.drive_md5

    assert drive_mirror.run_pass(db_session)["assets"] == 0   # copied once


def test_refiling_moves_the_drive_copy(db_session, drive, _fake_s3):
    first = _dossier(db_session)
    second = _dossier(db_session, project_name="Food parcels")
    _fake_s3["originals/a.jpg"] = b"bytes"
    asset = _asset(db_session, first.id)
    drive_mirror.mirror_assets(db_session)
    db_session.refresh(asset)
    file_id = asset.drive_file_id

    asset.project_id = second.id
    db_session.commit()
    drive_mirror.follow_refile(db_session, asset)
    db_session.refresh(second)
    assert asset.drive_file_id == file_id
    assert drive.files[file_id]["parents"] == [second.drive_media_folder_id]


def test_unfiling_trashes_the_drive_copy(db_session, drive, _fake_s3):
    d = _dossier(db_session)
    _fake_s3["originals/a.jpg"] = b"bytes"
    asset = _asset(db_session, d.id)
    drive_mirror.mirror_assets(db_session)
    db_session.refresh(asset)
    file_id = asset.drive_file_id

    asset.project_id = None
    db_session.commit()
    drive_mirror.follow_refile(db_session, asset)
    assert asset.drive_file_id is None
    assert drive.files[file_id]["trashed"] is True


def test_deleting_media_trashes_its_drive_copy(client, auth_headers, db_session, drive,
                                              _fake_s3, monkeypatch):
    import media_library_upload
    monkeypatch.setattr(media_library_upload, "delete_file", lambda key, cleanup_db=True: True)
    d = _dossier(db_session)
    _fake_s3["originals/a.jpg"] = b"bytes"
    asset = _asset(db_session, d.id)
    drive_mirror.mirror_assets(db_session)
    db_session.refresh(asset)
    file_id = asset.drive_file_id

    r = client.delete("/api/media-library/%d" % asset.id, headers=auth_headers)
    assert r.status_code == 200, r.text
    assert drive.files[file_id]["trashed"] is True


def test_an_issued_agreement_is_saved_into_drive(db_session, drive):
    d = _dossier(db_session)
    agreement = ProposalAgreement(
        proposal_id=d.id, project_title="Water well", location="Gaza",
        field_representative="Team Lead", approved_funding_usd=100.0, target_count=10,
        target_label="families", distribution_per_beneficiary="Water",
        total_planned_distribution="Water for 10 families", issued_at=datetime.utcnow())
    db_session.add(agreement)
    db_session.commit()

    assert drive_mirror.run_pass(db_session)["agreements"] == 1
    db_session.refresh(agreement)
    db_session.refresh(d)
    pdf = drive.files[agreement.drive_file_id]
    assert pdf["data"].startswith(b"%PDF")
    assert pdf["parents"] == [d.drive_agreement_folder_id]


# ── The real client's HTTP handling ───────────────────────────────────

class _Response:
    def __init__(self, status_code, headers=None, body=None):
        self.status_code, self.headers, self._body, self.text = status_code, headers or {}, body or {}, ""

    def json(self):
        return self._body


class _Session:
    def __init__(self, responses):
        self.responses, self.calls = list(responses), []

    def _call(self, *args, **kwargs):
        self.calls.append(kwargs)
        return self.responses.pop(0)

    post = get = put = patch = _call


def test_the_client_reads_drives_resumable_answers():
    session = _Session([
        _Response(200, {"Location": "https://upload/session"}),
        _Response(308, {"Range": "bytes=0-262143"}),   # "Resume Incomplete"
        _Response(308, {}),                             # nothing held yet
        _Response(200, body={"id": "f1", "size": "5"}),
        _Response(404),
    ])
    client = drive_client.DriveClient(session)
    uri = client.start_resumable_upload(name="a", parent_id="p", content_type="image/png", size=5)
    assert uri == "https://upload/session"

    got = client.upload_chunk(uri, b"x" * GRANULE, 0, 300000)
    assert (got.received, got.complete) == (GRANULE, False)
    assert session.calls[1]["allow_redirects"] is False   # a 308 is not a redirect here
    assert client.upload_status(uri, 300000).received == 0
    done = client.upload_chunk(uri, b"y", GRANULE, GRANULE + 1)
    assert done.complete and done.file["id"] == "f1"
    with pytest.raises(DriveSessionGone):
        client.upload_status(uri, 5)


# ── Moving existing project files ─────────────────────────────────────

def test_the_project_move_script_files_everything_under_its_project(
        db_session, drive, _fake_s3, monkeypatch):
    import database
    import s3_service
    from conftest import TestingSessionLocal
    from scripts import move_project_files_to_drive as move

    monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)
    deleted = []
    monkeypatch.setattr(s3_service, "get_s3_client", lambda: type(
        "C", (), {"delete_object": lambda self, Bucket, Key: deleted.append(Key)})())

    d = _dossier(db_session)
    svc.mark_funded(db_session, d, reviewer_id=None)
    report = svc.submit_report(db_session, d, narrative="Done.", submitted_ip=None)
    # A receipt from before the Drive portal, under the old public prefix.
    _fake_s3["images/invoice.pdf"] = b"%PDF-1.7 invoice"
    old = ProposalReportAttachment(report_id=report.id, filename="invoice.pdf",
                                   object_key="images/invoice.pdf", content_type="application/pdf",
                                   kind="document", size_bytes=16)
    db_session.add(old)
    _fake_s3["originals/a.jpg"] = b"photo"
    asset = _asset(db_session, d.id)
    db_session.commit()

    monkeypatch.setattr("sys.argv", ["move", "--dry-run"])
    assert move.main() == 0
    assert drive.files == {}

    monkeypatch.setattr("sys.argv", ["move"])
    assert move.main() == 0
    db_session.refresh(old)
    db_session.refresh(report)
    db_session.refresh(asset)
    assert drive.files[old.drive_file_id]["data"] == b"%PDF-1.7 invoice"
    assert drive.files[old.drive_file_id]["parents"] == [report.drive_folder_id]
    assert old.object_key == "images/invoice.pdf"          # kept until confirmed
    assert drive.files[asset.drive_file_id]["data"] == b"photo"

    monkeypatch.setattr("sys.argv", ["move", "--delete-from-server"])
    assert move.main() == 0
    db_session.refresh(old)
    assert old.object_key is None and deleted == ["images/invoice.pdf"]
    assert len([f for f in drive.files.values() if f["name"] == "invoice.pdf"]) == 1   # not copied twice
