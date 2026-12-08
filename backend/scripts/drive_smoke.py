"""Check a Google Drive configuration end to end, without touching the database.

    cd backend && python scripts/drive_smoke.py

With GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON and GOOGLE_DRIVE_SHARED_DRIVE_ID set
(and optionally GOOGLE_DRIVE_ROOT_FOLDER_ID), this:

  1. creates a folder "myzakat-smoke-<time>" under the root;
  2. uploads 1 MiB + 123 bytes through a resumable session in four chunks,
     asking Drive where it stands between chunks, exactly as the portal does;
  3. reads the file back and compares it byte for byte;
  4. moves both to the Drive trash.

Prints each step; exits non-zero on the first failure, naming it. Nothing it
creates is left outside the trash.
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import drive_client  # noqa: E402


def step(label):
    print("…", label, flush=True)


def main() -> int:
    if not drive_client.is_enabled():
        print("Drive is not configured: set GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON and "
              "GOOGLE_DRIVE_SHARED_DRIVE_ID.")
        return 2
    client = drive_client.get_client()
    folder = None
    try:
        step("creating a folder under %s" % drive_client.root_folder_id())
        folder = client.create_folder("myzakat-smoke-%d" % int(time.time()),
                                      drive_client.root_folder_id())
        print("   folder", folder["id"])

        data = os.urandom(4 * drive_client.CHUNK_GRANULE + 123)
        step("opening a resumable upload of %d bytes" % len(data))
        uri = client.start_resumable_upload(name="smoke.bin", parent_id=folder["id"],
                                            content_type="application/octet-stream",
                                            size=len(data), app_properties={"myzakat": "1"})
        offset, result = 0, None
        while True:
            status = client.upload_status(uri, len(data))
            assert status.received == offset, "Drive holds %d, expected %d" % (status.received, offset)
            chunk = data[offset:offset + drive_client.CHUNK_GRANULE * 2]
            result = client.upload_chunk(uri, chunk, offset, len(data))
            print("   sent %d-%d, Drive holds %d" % (offset, offset + len(chunk) - 1, result.received))
            if result.complete:
                break
            offset = result.received
        file_id = result.file["id"]
        print("   file", file_id, "md5", result.file.get("md5Checksum"))

        step("reading it back")
        back = client.download(file_id)
        assert back == data, "the bytes read back differ (%d vs %d)" % (len(back), len(data))
        print("   identical")
        return 0
    except Exception as exc:
        print("FAILED:", exc)
        return 1
    finally:
        if folder is not None:
            step("moving the test folder to the Drive trash")
            try:
                client.trash(folder["id"])
            except Exception as exc:
                print("   could not trash it:", exc)


if __name__ == "__main__":
    sys.exit(main())
