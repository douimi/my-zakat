"""Photos and videos filed under a fundraising project (migration 50).

Field staff see fundraising projects next to proposals in the media library,
upload into them (directly or resumably through Drive), and move media
between the two kinds of folder. A folder id is "7" for proposal 7 and "f3"
for fundraising project 3.
"""
import itertools

import pytest

import drive_client
import media_imports
from models import FundraisingProject, MediaAsset, MediaImport
from tests.drive_fake import FakeDrive
from tests.test_field_media import _jpeg
from tests.test_media_library_api import (  # noqa: F401 — fixtures are used by name
    _make_asset,
    _upload,
    fake_s3,
    no_compression,
)
from tests.test_media_library_projects import _project

_n = itertools.count(1)
GRANULE = drive_client.CHUNK_GRANULE


def _fundraising(db_session, title="Winter blankets", status="active", is_active=True):
    p = FundraisingProject(title=title, slug="appeal-%d" % next(_n), short_description="s",
                           goal_cents=100000, status=status, is_active=is_active)
    db_session.add(p)
    db_session.commit()
    db_session.refresh(p)
    return p


def test_fundraising_projects_are_folders_field_staff_can_file_under(
        client, db_session, field_staff_headers):
    appeal = _fundraising(db_session)
    archived = _fundraising(db_session, title="Old appeal", is_active=False)
    dossier = _project(db_session)
    folders = client.get("/api/media-library/projects", headers=field_staff_headers).json()["projects"]
    by_id = {f["folder_id"]: f for f in folders}
    assert by_id["f%d" % appeal.id]["kind"] == "fundraising"
    assert by_id["f%d" % appeal.id]["fileable"] is True
    assert by_id["f%d" % appeal.id]["name"] == "Winter blankets"
    assert by_id["f%d" % archived.id]["status"] == "archived"
    assert by_id[str(dossier.id)]["kind"] == "proposal"


def test_upload_files_media_under_a_fundraising_project(
        client, db_session, field_staff_headers, fake_s3, no_compression):
    appeal = _fundraising(db_session)
    r = _upload(client, field_staff_headers, project_id="f%d" % appeal.id)
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["project_id"], body["fundraising_project_id"], body["folder_id"]) == \
        (None, appeal.id, "f%d" % appeal.id)

    folders = client.get("/api/media-library/projects", headers=field_staff_headers).json()["projects"]
    folder = next(f for f in folders if f["folder_id"] == "f%d" % appeal.id)
    assert folder["asset_count"] == 1
    # Not counted as Unassigned.
    assert not any(f["folder_id"] is None for f in folders)


@pytest.mark.parametrize("raw,code", [("fx", 400), ("f", 400), ("f424242", 404)])
def test_a_bad_fundraising_folder_is_refused_before_storing_anything(
        client, field_staff_headers, fake_s3, no_compression, raw, code):
    assert _upload(client, field_staff_headers, project_id=raw).status_code == code
    assert fake_s3 == {}


def test_listing_and_refiling_between_the_two_kinds_of_folder(
        client, db_session, auth_headers, admin_user):
    appeal = _fundraising(db_session)
    dossier = _project(db_session)
    asset = _make_asset(db_session, admin_user.id)
    loose = _make_asset(db_session, admin_user.id, filename="b.jpg")

    r = client.post("/api/media-library/%d/project" % asset.id, headers=auth_headers,
                    json={"project_id": "f%d" % appeal.id})
    assert r.status_code == 200 and r.json()["folder_id"] == "f%d" % appeal.id

    listed = client.get("/api/media-library", headers=auth_headers,
                        params={"project_id": "f%d" % appeal.id}).json()["items"]
    assert [i["id"] for i in listed] == [asset.id]
    unassigned = client.get("/api/media-library", headers=auth_headers,
                            params={"project_id": "unassigned"}).json()["items"]
    assert [i["id"] for i in unassigned] == [loose.id]

    # Moving it to a proposal takes it out of the fundraising project.
    r = client.post("/api/media-library/%d/project" % asset.id, headers=auth_headers,
                    json={"project_id": dossier.id})
    assert (r.json()["project_id"], r.json()["fundraising_project_id"]) == (dossier.id, None)


def test_the_originals_zip_of_a_fundraising_folder(client, db_session, auth_headers, admin_user, monkeypatch):
    appeal = _fundraising(db_session)
    asset = _make_asset(db_session, admin_user.id)
    asset.fundraising_project_id = appeal.id
    _make_asset(db_session, admin_user.id, filename="other.jpg")
    db_session.commit()
    import routers.media_library_files as files
    seen = {}
    monkeypatch.setattr(files, "_zip_entries", lambda assets: seen.setdefault("ids", [a.id for a in assets]) and iter(()))
    monkeypatch.setattr(files, "_iter_zip", lambda entries: iter([b""]))
    r = client.get("/api/media-library/originals/zip", headers=auth_headers,
                   params={"project_id": "f%d" % appeal.id})
    assert r.status_code == 200
    assert seen["ids"] == [asset.id]


# ── Resumable upload through Drive ───────────────────────────────────

@pytest.fixture
def drive(monkeypatch):
    fake = FakeDrive()
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", "shared-drive")
    monkeypatch.delenv("SITE_MEDIA_STORAGE", raising=False)
    drive_client.set_client_for_tests(fake)
    import s3_service
    objects = {}
    monkeypatch.setattr(s3_service, "upload_file",
                        lambda content, key, **kw: objects.__setitem__(key, content) or key)
    monkeypatch.setattr(s3_service, "download_file", lambda key: objects.get(key))
    yield fake
    drive_client.reset_for_tests()


def test_field_staff_send_resumably_into_a_fundraising_project(
        client, db_session, drive, field_staff_headers):
    appeal = _fundraising(db_session)
    photo = _jpeg()
    r = client.post("/api/media-library/uploads", headers=field_staff_headers,
                    json={"filename": "a.jpg", "size_bytes": len(photo), "content_type": "image/jpeg",
                          "project_id": "f%d" % appeal.id})
    assert r.status_code == 201, r.text
    up = r.json()
    offset = 0
    while offset < len(photo):
        chunk = photo[offset:offset + GRANULE]
        last = client.put("/api/drive-uploads/%s" % up["upload_id"], content=chunk,
                          headers={"X-Upload-Secret": up["upload_secret"],
                                   "Content-Range": "bytes %d-%d/%d" % (offset, offset + len(chunk) - 1, len(photo))})
        assert last.status_code == 200, last.text
        offset = last.json()["bytes_received"]

    db_session.refresh(appeal)
    row = db_session.query(MediaImport).one()
    assert row.fundraising_project_id == appeal.id and row.proposal_id is None
    assert drive.files[row.drive_file_id]["parents"] == [appeal.drive_media_folder_id]
    # Numbered when its folder was made (it had none: created outside the admin).
    assert appeal.project_no is not None
    assert drive.files[appeal.drive_folder_id]["name"] == "P%d — Winter blankets" % appeal.project_no
    assert drive.files[appeal.drive_media_folder_id]["name"] == "3. Photos & videos"
    category = drive.files[appeal.drive_folder_id]["parents"][0]
    assert drive.files[category]["name"] == "1. Projects"

    assert media_imports.process_pending(db_session) == 1
    asset = db_session.query(MediaAsset).one()
    assert (asset.fundraising_project_id, asset.project_id, asset.status) == (appeal.id, None, "submitted")
