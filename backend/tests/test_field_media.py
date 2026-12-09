"""Photos and videos from the field: resumable upload into Drive, import by
the worker into the media library, review, and what the team sees."""
import io
import shutil
import subprocess

import pytest
from PIL import Image

import drive_client
import media_imports
import proposal_service as svc
from auth_utils import create_portal_token
from models import MediaAsset, MediaImport, ProjectProposal, ProposalReportAttachment
from tests.drive_fake import FakeDrive

TEAM = "field-team@example.com"
GRANULE = drive_client.CHUNK_GRANULE


@pytest.fixture
def drive(monkeypatch):
    fake = FakeDrive()
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", "shared-drive")
    monkeypatch.delenv("SITE_MEDIA_STORAGE", raising=False)
    drive_client.set_client_for_tests(fake)
    yield fake
    drive_client.reset_for_tests()


@pytest.fixture(autouse=True)
def store(monkeypatch):
    import s3_service
    objects = {}
    monkeypatch.setattr(s3_service, "upload_file",
                        lambda content, key, **kw: objects.__setitem__(key, content) or key)
    monkeypatch.setattr(s3_service, "download_file", lambda key: objects.get(key))
    for name in ("send_proposal_funded", "send_report_received"):
        import email_service
        monkeypatch.setattr(email_service, name, lambda **kw: True)
    return objects


@pytest.fixture
def portal():
    return {"Authorization": "Bearer %s" % create_portal_token(TEAM)}


@pytest.fixture
def dossier(db_session):
    d = ProjectProposal(email=TEAM, full_name="Team", status="funded")
    db_session.add(d)
    db_session.commit()
    db_session.refresh(d)
    return d


def _jpeg(size=(800, 600)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 120, 40)).save(buf, "JPEG", quality=90)
    return buf.getvalue()


def _send(client, open_path, headers, data, name, ctype):
    r = client.post(open_path, headers=headers,
                    json={"filename": name, "size_bytes": len(data), "content_type": ctype})
    assert r.status_code == 201, r.text
    up = r.json()
    offset, last = 0, None
    while offset < len(data):
        chunk = data[offset:offset + GRANULE]
        last = client.put("/api/drive-uploads/%s" % up["upload_id"], content=chunk,
                          headers={"X-Upload-Secret": up["upload_secret"],
                                   "Content-Range": "bytes %d-%d/%d" % (offset, offset + len(chunk) - 1, len(data))})
        if last.status_code != 200:
            return last
        offset = last.json()["bytes_received"]
    return last


def test_a_field_photo_lands_in_review_with_its_original_in_drive(
        client, db_session, drive, dossier, portal, auth_headers):
    photo = _jpeg()
    r = _send(client, "/api/project-proposals/portal/%d/media/uploads" % dossier.id,
              portal, photo, "distribution.jpg", "image/jpeg")
    assert r.json()["status"] == "complete"
    assert r.json()["media"]["status"] == "pending"
    db_session.refresh(dossier)
    row = db_session.query(MediaImport).one()
    assert drive.files[row.drive_file_id]["parents"] == [dossier.drive_media_folder_id]

    # The team sees it being prepared.
    listed = client.get("/api/project-proposals/portal/%d/media" % dossier.id, headers=portal).json()
    assert listed["items"][0]["status"] == "processing"

    assert media_imports.process_pending(db_session) == 1
    asset = db_session.query(MediaAsset).filter_by(project_id=dossier.id).one()
    assert (asset.status, asset.media_type, asset.drive_file_id) == ("submitted", "image", row.drive_file_id)
    assert asset.original_key is None and asset.original_size_bytes == len(photo)

    # In review for the team; the admin downloads the original from Drive.
    listed = client.get("/api/project-proposals/portal/%d/media" % dossier.id, headers=portal).json()
    assert listed["items"][0]["status"] == "in_review"
    original = client.get("/api/media-library/%d/original" % asset.id, headers=auth_headers)
    assert original.status_code == 200 and original.content == photo

    # Published in bulk, and the team sees it.
    client.post("/api/media-library/bulk/review", headers=auth_headers,
                json={"ids": [asset.id], "decision": "approve"})
    listed = client.get("/api/project-proposals/portal/%d/media" % dossier.id, headers=portal).json()
    assert listed["items"][0]["status"] == "published"


def test_only_photos_and_videos_are_accepted_from_the_field(client, drive, dossier, portal):
    pdf = b"%PDF-1.7 " + b"x" * 2000
    r = _send(client, "/api/project-proposals/portal/%d/media/uploads" % dossier.id,
              portal, pdf, "receipt.pdf", "application/pdf")
    assert r.status_code == 400
    assert r.json()["status"] == "rejected"


def test_field_media_needs_an_approved_project(client, db_session, drive, portal):
    d = ProjectProposal(email=TEAM, full_name="Team", status="submitted")
    db_session.add(d)
    db_session.commit()
    r = client.post("/api/project-proposals/portal/%d/media/uploads" % d.id, headers=portal,
                    json={"filename": "a.jpg", "size_bytes": 10})
    assert r.status_code == 409


def test_a_reports_photos_also_go_to_review_but_stay_in_the_report(
        client, db_session, drive, dossier, portal, auth_headers, monkeypatch):
    import media_library_upload
    monkeypatch.setattr(media_library_upload, "delete_file", lambda key, cleanup_db=True: True)
    report = svc.submit_report(db_session, dossier, narrative="Done.", submitted_ip=None)
    _send(client, "/api/project-proposals/portal/%d/report/uploads" % dossier.id,
          portal, _jpeg(), "proof.jpg", "image/jpeg")
    attachment = db_session.query(ProposalReportAttachment).filter_by(report_id=report.id).one()
    assert db_session.query(MediaImport).one().drive_file_id == attachment.drive_file_id
    media_imports.process_pending(db_session)
    asset = db_session.query(MediaAsset).filter_by(project_id=dossier.id).one()

    # Deleting the reviewed photo never trashes the report's evidence.
    client.delete("/api/media-library/%d" % asset.id, headers=auth_headers)
    assert drive.files[attachment.drive_file_id]["trashed"] is False


def test_field_staff_upload_resumably_into_their_workspace(
        client, db_session, drive, field_staff_headers, field_staff_user):
    r = _send(client, "/api/media-library/uploads", field_staff_headers, _jpeg(), "a.jpg", "image/jpeg")
    assert r.json()["status"] == "complete"
    pending = client.get("/api/media-library/imports", headers=field_staff_headers).json()["items"]
    assert len(pending) == 1
    media_imports.process_pending(db_session)
    asset = db_session.query(MediaAsset).filter_by(owner_id=field_staff_user.id).one()
    assert asset.status == "submitted"


def test_a_broken_video_fails_with_a_reason_the_team_can_read(
        client, db_session, drive, dossier, portal):
    fake_video = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 5000
    _send(client, "/api/project-proposals/portal/%d/media/uploads" % dossier.id,
          portal, fake_video, "clip.mp4", "video/mp4")
    media_imports.process_pending(db_session)
    row = db_session.query(MediaImport).one()
    assert row.status == "failed" and row.error
    listed = client.get("/api/project-proposals/portal/%d/media" % dossier.id, headers=portal).json()
    assert listed["items"][0]["status"] == "failed"


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
def test_a_field_video_is_transcoded_with_a_thumbnail(
        client, db_session, drive, dossier, portal, tmp_path, store):
    src = tmp_path / "clip.mp4"
    subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=duration=2:size=640x360:rate=15",
                    "-pix_fmt", "yuv420p", str(src)], capture_output=True, check=True)
    data = src.read_bytes()
    _send(client, "/api/project-proposals/portal/%d/media/uploads" % dossier.id,
          portal, data, "clip.mp4", "video/mp4")
    assert media_imports.process_pending(db_session) == 1
    asset = db_session.query(MediaAsset).filter_by(project_id=dossier.id).one()
    assert asset.media_type == "video" and asset.content_type == "video/mp4"
    assert asset.thumbnail_key and store[asset.thumbnail_key][:2] == b"\xff\xd8"
    assert (asset.width, asset.height) == (640, 360)
