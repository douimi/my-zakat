"""Originals: the untouched upload is kept, stays private, and can be downloaded
as-is (one file, or several in a ZIP) by its owner, admins and managers."""
import io
import zipfile

import pytest

from media_library_upload import process_upload_bytes
from models import MediaAsset

JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00" + b"\x00" * 64


@pytest.fixture
def fake_s3(monkeypatch):
    """One in-memory bucket behind both the upload pipeline and the download routes."""
    store = {}

    def _upload(content, object_key, content_type=None, metadata=None):
        store[object_key] = (content, content_type)
        return f"http://s3.test/{object_key}"

    def _delete(object_key, cleanup_db=True):
        store.pop(object_key, None)
        return True

    def _info(object_key):
        if object_key not in store:
            return None
        content, content_type = store[object_key]
        return {"size": len(content), "content_type": content_type or "application/octet-stream"}

    def _chunks(object_key, chunk_size=1024 * 1024):
        content = store[object_key][0]
        # Small chunks so the ZIP is really built across several writes.
        for i in range(0, len(content), 7):
            yield content[i:i + 7]

    monkeypatch.setattr("media_library_upload.upload_file", _upload)
    monkeypatch.setattr("media_library_upload.delete_file", _delete)
    monkeypatch.setattr("routers.media_library_files.get_file_info", _info)
    monkeypatch.setattr("routers.media_library_files.iter_file_chunks", _chunks)
    monkeypatch.setattr("routers.media_library_files.file_exists", lambda key: key in store)
    return store


@pytest.fixture
def recompressing(monkeypatch):
    """Stand-in for Pillow/ffmpeg: the web copy differs from what was uploaded."""
    monkeypatch.setattr("media_library_upload.should_compress_image", lambda ct: True)
    monkeypatch.setattr("media_library_upload.compress_image", lambda data: b"WEB-COPY" + data)
    monkeypatch.setattr("media_library_upload.strip_image_metadata", lambda data: data)
    monkeypatch.setattr("media_library_upload._default_image_dimensions", lambda data: (800, 600))


def _upload(client, headers, filename="IMG_0042.jpg", content=JPEG_BYTES):
    response = client.post(
        "/api/media-library",
        headers=headers,
        files={"file": (filename, content, "image/jpeg")},
    )
    assert response.status_code == 201, response.text
    return response.json()


# ── Pipeline ─────────────────────────────────────────────────────────

def test_processing_keeps_the_uploaded_bytes_untouched():
    processed = process_upload_bytes(
        "image/jpeg", JPEG_BYTES,
        should_compress_image_fn=lambda ct: True,
        compress_image_fn=lambda data: b"recompressed",
    )
    assert processed.original_content == JPEG_BYTES
    assert processed.original_content_type == "image/jpeg"
    assert processed.content != JPEG_BYTES


# ── Upload ───────────────────────────────────────────────────────────

def test_upload_stores_the_original_beside_the_web_copy(
    client, field_staff_headers, fake_s3, recompressing, db_session
):
    body = _upload(client, field_staff_headers)
    asset = db_session.get(MediaAsset, body["id"])

    assert asset.original_key == f"originals/{asset.object_key}"
    assert fake_s3[asset.original_key] == (JPEG_BYTES, "image/jpeg")
    assert fake_s3[asset.object_key][0] != JPEG_BYTES
    assert asset.original_size_bytes == len(JPEG_BYTES)

    assert body["has_original"] is True
    assert body["original_url"] == f"/api/media-library/{asset.id}/original"
    # The key is never handed out: nothing but the download route addresses it.
    assert asset.original_key not in str(body)


def test_deleting_an_asset_deletes_its_original(
    client, field_staff_headers, fake_s3, recompressing, db_session
):
    body = _upload(client, field_staff_headers)
    original_key = db_session.get(MediaAsset, body["id"]).original_key

    response = client.delete(f"/api/media-library/{body['id']}", headers=field_staff_headers)
    assert response.status_code == 200, response.text
    assert original_key not in fake_s3


def test_a_failed_web_copy_upload_leaves_no_orphan_original(
    client, field_staff_headers, fake_s3, recompressing, monkeypatch
):
    real_upload = __import__("media_library_upload").upload_file

    def _fail_on_web_copy(content, object_key, content_type=None, metadata=None):
        if not object_key.startswith("originals/"):
            raise RuntimeError("storage down")
        return real_upload(content, object_key, content_type=content_type)

    monkeypatch.setattr("media_library_upload.upload_file", _fail_on_web_copy)
    with pytest.raises(RuntimeError):
        client.post(
            "/api/media-library",
            headers=field_staff_headers,
            files={"file": ("a.jpg", JPEG_BYTES, "image/jpeg")},
        )
    assert not any(key.startswith("originals/") for key in fake_s3)


# ── Single download ──────────────────────────────────────────────────

def test_the_owner_downloads_the_exact_original_with_its_filename(
    client, field_staff_headers, fake_s3, recompressing
):
    body = _upload(client, field_staff_headers, filename="بئر رفح.jpg")
    response = client.get(body["original_url"], headers=field_staff_headers)

    assert response.status_code == 200
    assert response.content == JPEG_BYTES
    assert response.headers["content-type"] == "image/jpeg"
    disposition = response.headers["content-disposition"]
    assert disposition.startswith("attachment;")
    assert "filename*=UTF-8''%D8%A8%D8%A6%D8%B1" in disposition


def test_a_manager_can_download_anyones_original(
    client, field_staff_headers, manager_headers, fake_s3, recompressing
):
    body = _upload(client, field_staff_headers)
    assert client.get(body["original_url"], headers=manager_headers).status_code == 200


def test_another_field_agent_cannot_download_it(
    client, field_staff_headers, other_field_staff_headers, fake_s3, recompressing
):
    body = _upload(client, field_staff_headers)
    assert client.get(body["original_url"], headers=other_field_staff_headers).status_code == 404


def test_a_public_assets_original_is_still_private(
    client, field_staff_headers, fake_s3, recompressing, db_session
):
    body = _upload(client, field_staff_headers)
    asset = db_session.get(MediaAsset, body["id"])
    asset.status = "public"
    db_session.commit()

    client.cookies.clear()
    assert client.get(body["original_url"]).status_code == 404


def test_a_legacy_asset_explains_that_its_original_was_not_kept(
    client, manager_headers, field_staff_user, db_session
):
    asset = MediaAsset(
        owner_id=field_staff_user.id, object_key="workspaces/1/2026/01/old.jpg",
        filename="old.jpg", media_type="image", content_type="image/jpeg",
        size_bytes=10, search_text="old.jpg",
    )
    db_session.add(asset)
    db_session.commit()

    response = client.get(f"/api/media-library/{asset.id}/original", headers=manager_headers)
    assert response.status_code == 404
    assert "not kept" in response.json()["detail"]


# ── ZIP ──────────────────────────────────────────────────────────────

def _zip_names_and_bytes(response):
    archive = zipfile.ZipFile(io.BytesIO(response.content))
    assert archive.testzip() is None
    return {name: archive.read(name) for name in archive.namelist()}


def test_zip_of_a_selection_holds_the_originals_with_unique_names(
    client, field_staff_headers, manager_headers, fake_s3, recompressing
):
    first = _upload(client, field_staff_headers, filename="IMG.jpg", content=JPEG_BYTES + b"1")
    second = _upload(client, field_staff_headers, filename="IMG.jpg", content=JPEG_BYTES + b"2")

    response = client.get(
        f"/api/media-library/originals/zip?ids={first['id']},{second['id']}",
        headers=manager_headers,
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/zip"
    assert _zip_names_and_bytes(response) == {
        "IMG.jpg": JPEG_BYTES + b"1",
        "IMG (2).jpg": JPEG_BYTES + b"2",
    }


def test_zip_uses_the_web_copy_for_legacy_assets_and_says_so(
    client, manager_headers, field_staff_user, db_session, fake_s3
):
    asset = MediaAsset(
        owner_id=field_staff_user.id, object_key="workspaces/1/2026/01/old.jpg",
        filename="old.jpg", media_type="image", content_type="image/jpeg",
        size_bytes=3, search_text="old.jpg",
    )
    db_session.add(asset)
    db_session.commit()
    fake_s3[asset.object_key] = (b"web", "image/jpeg")

    response = client.get(f"/api/media-library/originals/zip?ids={asset.id}", headers=manager_headers)
    assert _zip_names_and_bytes(response) == {"old_web.jpg": b"web"}


def test_zip_lists_files_missing_from_storage(
    client, field_staff_headers, manager_headers, fake_s3, recompressing, db_session
):
    body = _upload(client, field_staff_headers, filename="lost.jpg")
    fake_s3.pop(db_session.get(MediaAsset, body["id"]).original_key)

    files = _zip_names_and_bytes(
        client.get(f"/api/media-library/originals/zip?ids={body['id']}", headers=manager_headers)
    )
    assert list(files) == ["FICHIERS-MANQUANTS.txt"]
    assert b"lost.jpg" in files["FICHIERS-MANQUANTS.txt"]


def test_a_field_agent_only_ever_gets_their_own_files_in_a_zip(
    client, field_staff_headers, other_field_staff_headers, fake_s3, recompressing
):
    mine = _upload(client, field_staff_headers, filename="mine.jpg", content=JPEG_BYTES + b"m")
    theirs = _upload(client, other_field_staff_headers, filename="theirs.jpg", content=JPEG_BYTES + b"t")

    response = client.get(
        f"/api/media-library/originals/zip?ids={mine['id']},{theirs['id']}",
        headers=field_staff_headers,
    )
    assert list(_zip_names_and_bytes(response)) == ["mine.jpg"]


def test_zip_of_a_workspace(
    client, field_staff_headers, manager_headers, field_staff_user, fake_s3, recompressing
):
    _upload(client, field_staff_headers, filename="a.jpg", content=JPEG_BYTES + b"a")
    _upload(client, field_staff_headers, filename="b.jpg", content=JPEG_BYTES + b"b")

    response = client.get(
        f"/api/media-library/originals/zip?owner_id={field_staff_user.id}", headers=manager_headers,
    )
    assert sorted(_zip_names_and_bytes(response)) == ["a.jpg", "b.jpg"]


@pytest.mark.parametrize("query", ["", "ids=abc", "ids=0", "project_id=x", "owner_id=-1"])
def test_zip_rejects_a_missing_or_malformed_filter(client, manager_headers, query):
    response = client.get(f"/api/media-library/originals/zip?{query}", headers=manager_headers)
    assert response.status_code == 400


def test_zip_needs_a_signed_in_staff_member(client, donor_headers):
    client.cookies.clear()
    assert client.get("/api/media-library/originals/zip?ids=1").status_code == 404
    assert client.get("/api/media-library/originals/zip?ids=1", headers=donor_headers).status_code == 404


# ── Legacy public image route ────────────────────────────────────────

@pytest.mark.parametrize("key", [
    "originals/workspaces/1/2026/12/abc.jpg",
    "workspaces/1/2026/12/abc.jpg",
    "sponsorship/3/abc.pdf",
])
def test_the_legacy_image_route_cannot_reach_private_keys(client, monkeypatch, key):
    monkeypatch.setattr("routers.static_files.file_exists", lambda k: True)
    monkeypatch.setattr("routers.static_files.download_file", lambda k: JPEG_BYTES)
    response = client.get(f"/api/uploads/media/images/http://s3.test/myzakat-media/{key}")
    assert response.status_code == 404
