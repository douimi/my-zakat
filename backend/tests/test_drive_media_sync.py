"""Drive → site: the projects' Drive folders decide where each photo and video
belongs, which new ones go to review, and which disappear from the site."""
import itertools

import pytest

import drive_client
import drive_media_sync as sync
from models import FundraisingProject, MediaAsset, MediaImport
from tests.drive_fake import FakeDrive

ROOT = "shared-drive"
_n = itertools.count(1)


@pytest.fixture
def drive(monkeypatch):
    fake = FakeDrive()
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", ROOT)
    monkeypatch.delenv("DRIVE_MEDIA_SYNC", raising=False)
    drive_client.set_client_for_tests(fake)
    yield fake
    drive_client.reset_for_tests()


def _appeal(db, drive, title):
    folder = drive.create_folder(f"P{next(_n)} — {title}", ROOT)["id"]
    media = drive.create_folder("3. Photos & videos", folder)["id"]
    reports = drive.create_folder("2. Reports", folder)["id"]
    p = FundraisingProject(title=title, slug=f"appeal-{next(_n)}", short_description="s", goal_cents=100000,
                           status="completed", is_active=True, drive_folder_id=folder, drive_media_folder_id=media)
    db.add(p)
    db.commit()
    db.refresh(p)
    p._reports = reports
    return p


def _asset(db, project, file_id, status="public", name="photo.jpg"):
    a = MediaAsset(object_key=f"k/{next(_n)}", filename=name, media_type="image", content_type="image/jpeg",
                   fundraising_project_id=project.id, drive_file_id=file_id, status=status)
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


def _run(db):
    plan = sync.build_plan(db)
    return plan, sync.apply_plan(db, plan)


def test_a_new_photo_in_a_project_folder_goes_to_review_not_online(db_session, drive):
    blankets = _appeal(db_session, drive, "Winter blankets")
    photo = drive.add_file("IMG_1.jpg", blankets.drive_media_folder_id, "image/jpeg")
    drive.add_file("notes.pdf", blankets.drive_media_folder_id, "application/pdf")  # not media

    plan, counts = _run(db_session)
    assert counts["imported"] == 1
    row = db_session.query(MediaImport).one()
    assert row.drive_file_id == photo["id"]
    assert row.fundraising_project_id == blankets.id
    assert row.publish is False          # the owner's rule: review first
    assert row.source == "drive_sync"

    # The next pass does not queue it again.
    _plan, again = _run(db_session)
    assert again["imported"] == 0


def test_a_file_moved_to_another_project_folder_moves_its_photo_on_the_site(db_session, drive):
    blankets = _appeal(db_session, drive, "Winter blankets")
    chicken = _appeal(db_session, drive, "Chicken distribution")
    photo = drive.add_file("chicken.jpg", blankets.drive_media_folder_id, "image/jpeg")
    asset = _asset(db_session, blankets, photo["id"])

    drive.move(photo["id"], chicken.drive_media_folder_id)
    _plan, counts = _run(db_session)

    assert counts["moved"] == 1
    db_session.refresh(asset)
    assert asset.fundraising_project_id == chicken.id
    assert asset.status == "public"      # the review already happened


def test_a_file_taken_out_of_every_project_folder_hides_its_photo_and_brings_it_back_on_return(db_session, drive):
    blankets = _appeal(db_session, drive, "Winter blankets")
    to_check = drive.create_folder("_To check", ROOT)["id"]
    keep = [drive.add_file(f"k{i}.jpg", blankets.drive_media_folder_id, "image/jpeg") for i in range(12)]
    for f in keep:
        _asset(db_session, blankets, f["id"])
    dup = drive.add_file("duplicate.jpg", blankets.drive_media_folder_id, "image/jpeg")
    asset = _asset(db_session, blankets, dup["id"])

    drive.move(dup["id"], to_check)
    _plan, counts = _run(db_session)
    assert counts["hidden"] == 1
    db_session.refresh(asset)
    assert asset.status == "private"
    assert asset.drive_hidden_status == "public"
    assert db_session.query(MediaAsset).count() == 13   # nothing deleted

    drive.move(dup["id"], blankets.drive_media_folder_id)
    _plan, counts = _run(db_session)
    assert counts["restored"] == 1
    db_session.refresh(asset)
    assert asset.status == "public"
    assert asset.drive_hidden_at is None


def test_report_files_and_the_sites_own_copies_are_left_alone(db_session, drive):
    blankets = _appeal(db_session, drive, "Winter blankets")
    in_reports = drive.add_file("receipt-photo.jpg", blankets._reports, "image/jpeg")
    asset = _asset(db_session, blankets, in_reports["id"])
    copy = drive.upload_bytes(name="upload.jpg", parent_id=blankets.drive_media_folder_id,
                              content_type="image/jpeg", data=b"y",
                              app_properties={"myzakat": "1", "kind": "media_asset", "asset_id": "99"})

    plan, counts = _run(db_session)
    assert counts == {"imported": 0, "moved": 0, "hidden": 0, "restored": 0}
    db_session.refresh(asset)
    assert asset.status == "public"      # present in the project folder (its reports)
    assert not any(i["filename"] == "upload.jpg" for i in plan.imports)
    assert copy["id"]


def test_nothing_is_hidden_when_a_folder_could_not_be_read(db_session, drive):
    blankets = _appeal(db_session, drive, "Winter blankets")
    chicken = _appeal(db_session, drive, "Chicken distribution")
    photo = drive.add_file("a.jpg", chicken.drive_media_folder_id, "image/jpeg")
    asset = _asset(db_session, chicken, photo["id"])
    drive.fail_list_ids.add(chicken.drive_folder_id)

    plan, counts = _run(db_session)
    assert plan.complete is False
    assert counts["hidden"] == 0
    db_session.refresh(asset)
    assert asset.status == "public"
    assert blankets.id


def test_a_mass_disappearance_is_held_back_for_a_human(db_session, drive):
    blankets = _appeal(db_session, drive, "Winter blankets")
    files = [drive.add_file(f"p{i}.jpg", blankets.drive_media_folder_id, "image/jpeg") for i in range(20)]
    for f in files:
        _asset(db_session, blankets, f["id"])
    for f in files:
        drive.trash(f["id"])

    plan, counts = _run(db_session)
    assert plan.hides_held_back is True
    assert counts["hidden"] == 0
    assert db_session.query(MediaAsset).filter(MediaAsset.status == "public").count() == 20

    # An admin who checked the Drive can confirm.
    plan = sync.build_plan(db_session)
    assert sync.apply_plan(db_session, plan, force_hides=True, trigger="admin")["hidden"] == 20


def test_the_worker_pass_can_be_switched_off(db_session, drive, monkeypatch):
    blankets = _appeal(db_session, drive, "Winter blankets")
    drive.add_file("IMG_1.jpg", blankets.drive_media_folder_id, "image/jpeg")
    monkeypatch.setenv("DRIVE_MEDIA_SYNC", "off")
    assert sync.run_pass(db_session) == {}
    assert db_session.query(MediaImport).count() == 0


def test_the_admin_sees_the_plan_before_applying_it(client, db_session, drive, auth_headers):
    blankets = _appeal(db_session, drive, "Winter blankets")
    drive.add_file("IMG_1.jpg", blankets.drive_media_folder_id, "image/jpeg")

    preview = client.get("/api/drive-folders/media-sync", headers=auth_headers)
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["imports"] == 1
    assert body["lists"]["imports"][0]["filename"] == "IMG_1.jpg"
    assert "file_id" not in body["lists"]["imports"][0]
    assert db_session.query(MediaImport).count() == 0     # a preview changes nothing

    done = client.post("/api/drive-folders/media-sync/apply", headers=auth_headers, json={})
    assert done.status_code == 200, done.text
    assert done.json()["applied"]["imported"] == 1
    assert client.get("/api/drive-folders/media-sync").status_code in (401, 403)
