"""The website's media stored in Google Drive (site_media_store.py).

s3_service keeps its functions and contracts and routes each key: website
media to Drive (read through a disk cache), the application's private files to
MinIO. Drive is FakeDrive; MinIO is an in-memory stand-in for boto's client.
"""
import io

import pytest

import drive_client
import s3_service
import site_media_store
from conftest import TestingSessionLocal
from models import DriveObject, DrivePath
from tests.drive_fake import FakeDrive


class FakeMinio:
    def __init__(self):
        self.objects = {}

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        self.objects[Key] = (bytes(Body), ContentType)

    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            from botocore.exceptions import ClientError
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")
        data, ctype = self.objects[Key]
        return {"ContentLength": len(data), "ContentType": ctype, "ETag": '"x"', "LastModified": None}

    def get_object(self, Bucket, Key, Range=None):
        if Key not in self.objects:
            from botocore.exceptions import ClientError
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        data = self.objects[Key][0]
        if Range:
            start, end = (int(x) for x in Range.replace("bytes=", "").split("-"))
            data = data[start:end + 1]
        return {"Body": io.BytesIO(data)}

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)

    def list_objects_v2(self, Bucket, Prefix="", **kw):
        keys = sorted(k for k in self.objects if k.startswith(Prefix))
        return {"Contents": [{"Key": k, "Size": len(self.objects[k][0]), "LastModified": None}
                             for k in keys], "IsTruncated": False}


@pytest.fixture
def minio(monkeypatch):
    fake = FakeMinio()
    monkeypatch.setattr(s3_service, "get_s3_client", lambda: fake)
    monkeypatch.setattr(s3_service, "ensure_bucket_exists", lambda: None)
    return fake


@pytest.fixture
def drive(monkeypatch, tmp_path, db_session):
    fake = FakeDrive()
    fake.downloads = 0
    original = fake.iter_content

    def counting(file_id, chunk_bytes=1024 * 1024):
        fake.downloads += 1
        return original(file_id, chunk_bytes)

    fake.iter_content = counting
    monkeypatch.setenv("GOOGLE_DRIVE_SHARED_DRIVE_ID", "shared-drive")
    monkeypatch.setenv("SITE_MEDIA_STORAGE", "drive")
    monkeypatch.setenv("DRIVE_CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.setattr(site_media_store, "session_factory", TestingSessionLocal)
    drive_client.set_client_for_tests(fake)
    yield fake
    drive_client.reset_for_tests()
    db_session.query(DriveObject).delete()
    db_session.query(DrivePath).delete()
    db_session.commit()


def _folder_path(drive, file_id):
    names = []
    parent = drive.files[file_id]["parents"][0]
    while parent in drive.files:
        names.append(drive.files[parent]["name"])
        parent = drive.files[parent]["parents"][0]
    return "/".join(reversed(names))


def _drive_file(drive, key, db_session):
    row = db_session.query(DriveObject).filter_by(object_key=key).one()
    return drive.files[row.drive_file_id]


# ── Where things go ───────────────────────────────────────────────────

def test_website_media_goes_to_its_section_folder_in_drive(drive, minio, db_session):
    url = s3_service.upload_file(b"slide bytes", "images/slide_1.jpg", content_type="image/jpeg",
                                 metadata={"type": "slideshow_image"})
    assert url.endswith("/api/uploads/media/images/slide_1.jpg")    # the URL does not change
    assert minio.objects == {}                                        # nothing on the server
    f = _drive_file(drive, "images/slide_1.jpg", db_session)
    assert f["data"] == b"slide bytes"
    assert _folder_path(drive, f["id"]) == "3. Website/Slideshow"


@pytest.mark.parametrize("key,meta,folder", [
    ("images/e.jpg", {"type": "event_image"}, "3. Website/Events"),
    ("videos/s.mp4", {"type": "story_video"}, "3. Website/Stories"),
    ("images/s_thumb.jpg", {"type": "video_thumbnail"}, "3. Website/Thumbnails"),
    ("workspaces/3/2026/12/abc.jpg", None, "3. Website/Media library"),
    ("originals/workspaces/3/2026/12/abc.jpg", None, "3. Website/Media library/Originals"),
    ("sponsorship/4/public/photo.jpg", None, "3. Website/Sponsorship photos"),
    ("images/logo.png", {"type": "site_logo"}, "3. Website/Site logo"),
])
def test_each_section_has_its_folder(drive, minio, db_session, key, meta, folder):
    s3_service.upload_file(b"x", key, content_type="image/jpeg", metadata=meta)
    assert _folder_path(drive, _drive_file(drive, key, db_session)["id"]) == folder


@pytest.mark.parametrize("key", [
    "sponsorship/4/0f1e.pdf",              # a child's documents
    "manual_proofs/manual_2026_x.pdf",     # proof of a manual donation
    "proposal-reports/7/abcd.pdf",         # a report attachment from before Drive
])
def test_the_applications_private_files_stay_on_the_server(drive, minio, key):
    s3_service.upload_file(b"private", key, content_type="application/pdf")
    assert key in minio.objects
    assert drive.files == {}


def test_without_the_switch_new_media_stays_on_the_server(drive, minio, monkeypatch):
    monkeypatch.setenv("SITE_MEDIA_STORAGE", "")
    s3_service.upload_file(b"x", "images/a.jpg", content_type="image/jpeg")
    assert "images/a.jpg" in minio.objects and drive.files == {}


def test_a_drive_failure_keeps_the_file_on_the_server(drive, minio, monkeypatch):
    def broken(**kw):
        raise drive_client.DriveError("down", status=503)
    monkeypatch.setattr(drive, "upload_bytes", broken)
    s3_service.upload_file(b"x", "images/a.jpg", content_type="image/jpeg",
                           metadata={"type": "gallery"})
    assert minio.objects["images/a.jpg"][0] == b"x"


# ── Reading ───────────────────────────────────────────────────────────

def test_reads_come_from_drive_once_then_from_the_cache(drive, minio):
    s3_service.upload_file(b"0123456789", "videos/v.mp4", content_type="video/mp4",
                           metadata={"type": "story_video"})
    assert s3_service.file_exists("videos/v.mp4")
    assert s3_service.get_file_info("videos/v.mp4")["size"] == 10
    assert s3_service.download_file("videos/v.mp4") == b"0123456789"
    assert s3_service.read_range("videos/v.mp4", 2, 5) == b"2345"
    assert b"".join(s3_service.iter_file_chunks("videos/v.mp4", 4)) == b"0123456789"
    assert drive.downloads == 1


def test_anything_not_moved_is_still_read_from_the_server(drive, minio):
    minio.objects["images/old.jpg"] = (b"legacy", "image/jpeg")
    assert s3_service.download_file("images/old.jpg") == b"legacy"
    assert s3_service.file_exists("images/old.jpg")
    assert drive.downloads == 0


def test_replacing_a_key_trashes_the_previous_drive_file(drive, minio, db_session):
    s3_service.upload_file(b"v1", "images/a.jpg", content_type="image/jpeg", metadata={"type": "gallery"})
    first = _drive_file(drive, "images/a.jpg", db_session)["id"]
    assert s3_service.download_file("images/a.jpg") == b"v1"
    s3_service.upload_file(b"v2", "images/a.jpg", content_type="image/jpeg", metadata={"type": "gallery"})
    assert drive.files[first]["trashed"] is True
    assert s3_service.download_file("images/a.jpg") == b"v2"


def test_deleting_puts_the_drive_file_in_the_trash(drive, minio, db_session):
    s3_service.upload_file(b"x", "images/a.jpg", content_type="image/jpeg", metadata={"type": "gallery"})
    file_id = _drive_file(drive, "images/a.jpg", db_session)["id"]
    assert s3_service.delete_file("images/a.jpg", cleanup_db=False)
    assert drive.files[file_id]["trashed"] is True
    assert not s3_service.file_exists("images/a.jpg")


def test_listings_include_both_stores(drive, minio):
    minio.objects["images/old.jpg"] = (b"legacy", "image/jpeg")
    s3_service.upload_file(b"new", "images/new.jpg", content_type="image/jpeg", metadata={"type": "gallery"})
    keys = sorted(f["key"] for f in s3_service.list_files("images/"))
    assert keys == ["images/new.jpg", "images/old.jpg"]


def test_folders_are_created_once(drive, minio):
    s3_service.upload_file(b"a", "images/a.jpg", content_type="image/jpeg", metadata={"type": "gallery"})
    s3_service.upload_file(b"b", "images/b.jpg", content_type="image/jpeg", metadata={"type": "gallery"})
    folders = [f for f in drive.files.values() if f["mimeType"] == drive_client.FOLDER_MIME]
    assert sorted(f["name"] for f in folders) == ["3. Website", "Gallery"]


# ── Through the public routes ─────────────────────────────────────────

def test_the_public_image_route_serves_from_drive(client, drive, minio):
    s3_service.upload_file(b"\x89PNG not really", "images/pic.png", content_type="image/png",
                           metadata={"type": "gallery"})
    r = client.get("/api/uploads/media/images/pic.png", headers={"Accept": "image/png"})
    assert r.status_code == 200
    assert r.content == b"\x89PNG not really"


def test_video_seeking_is_served_from_the_cache(client, drive, minio):
    data = bytes(range(256)) * 40
    s3_service.upload_file(data, "videos/clip.mp4", content_type="video/mp4",
                           metadata={"type": "story_video"})
    r = client.get("/api/uploads/media/videos/clip.mp4", headers={"Range": "bytes=100-199"})
    assert r.status_code == 206
    assert r.content == data[100:200]
    assert r.headers["content-range"] == "bytes 100-199/%d" % len(data)


# ── Moving what is already on the server ──────────────────────────────

def test_the_move_script_copies_site_media_and_keeps_private_files(drive, minio, monkeypatch,
                                                                    db_session, capsys):
    import database
    from scripts import move_site_media_to_drive as move
    monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)
    minio.objects["images/unused.jpg"] = (b"u", "image/jpeg")
    minio.objects["workspaces/1/2026/12/a.jpg"] = (b"w", "image/jpeg")
    minio.objects["sponsorship/2/doc.pdf"] = (b"secret", "application/pdf")

    monkeypatch.setattr("sys.argv", ["move", "--dry-run"])
    assert move.main() == 0
    assert drive.files == {}

    monkeypatch.setattr("sys.argv", ["move"])
    assert move.main() == 0
    assert _folder_path(drive, _drive_file(drive, "images/unused.jpg", db_session)["id"]) ==         "3. Website/Not linked - check before deleting"
    assert _drive_file(drive, "workspaces/1/2026/12/a.jpg", db_session)["data"] == b"w"
    assert "images/unused.jpg" in minio.objects          # kept until confirmed

    monkeypatch.setattr("sys.argv", ["move", "--delete-from-server"])
    assert move.main() == 0
    assert set(minio.objects) == {"sponsorship/2/doc.pdf"}
    assert s3_service.download_file("images/unused.jpg") == b"u"   # now from Drive


def test_the_move_script_finds_files_used_outside_the_usual_sections(
        drive, minio, monkeypatch, db_session):
    """An image shown only by a fundraising project, or inside a rich-text body,
    is in use: it must not be filed as "not linked"."""
    import database
    from models import FundraisingProject, Story
    from scripts import move_site_media_to_drive as move
    monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)
    db_session.add(FundraisingProject(
        title="Well", slug="well-x", short_description="s", goal_cents=100,
        image_url="https://myzakat.org/api/uploads/media/images/well%20photo.jpg"))
    db_session.add(Story(title="T", summary="s", content='<img src="/api/uploads/media/images/inline.jpg">'))
    db_session.commit()
    minio.objects["images/well photo.jpg"] = (b"w", "image/jpeg")
    minio.objects["images/inline.jpg"] = (b"i", "image/jpeg")

    monkeypatch.setattr("sys.argv", ["move"])
    assert move.main() == 0
    assert _folder_path(drive, _drive_file(drive, "images/well photo.jpg", db_session)["id"]) ==         "3. Website/Fundraising projects"
    assert _folder_path(drive, _drive_file(drive, "images/inline.jpg", db_session)["id"]) == "3. Website/Stories"
