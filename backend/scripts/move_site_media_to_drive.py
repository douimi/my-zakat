"""Move the website's existing media from MinIO into Google Drive.

    cd backend && python scripts/move_site_media_to_drive.py --dry-run
    cd backend && python scripts/move_site_media_to_drive.py
    cd backend && python scripts/move_site_media_to_drive.py --delete-from-server

Copies every website media object still in MinIO into Drive, under
Website/<section>, and records it in drive_objects; from then on the site reads
it from Drive. URLs do not change, so nothing on the site moves.

The section of a legacy `images/…` or `videos/…` file is found by asking which
content uses it (stories, events, gallery, …); a file nothing uses goes to
"Website/Unused", where staff can review it.

Safe to re-run: a key already in Drive is skipped. The MinIO copy is KEPT
unless --delete-from-server is given; run that only once the site has been
checked, as it is what makes the move final. The application's private files
(sponsorship documents, donation proofs, old report attachments) never move.
Report attachments uploaded before 2026-11-10 sit under images/<name>; they are
project files, skipped here and moved into their report's folder by
scripts/move_project_files_to_drive.py, which should run first.
Requires the Drive configuration; SITE_MEDIA_STORAGE need not be set yet.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import drive_client  # noqa: E402
import site_media_store  # noqa: E402
import s3_service  # noqa: E402

SECTION_BY_USAGE = {
    "gallery_items": "Gallery",
    "stories": "Stories",
    "testimonials": "Testimonials",
    "events": "Events",
    "programs": "Programs",
    "program_categories": "Program categories",
    "slideshow_slides": "Slideshow",
    "settings": "Site settings",
}


def minio_keys():
    """Every object key in the MinIO bucket, paging past 1,000."""
    client = s3_service.get_s3_client()
    token = None
    while True:
        kwargs = {"Bucket": s3_service.S3_BUCKET_NAME}
        if token:
            kwargs["ContinuationToken"] = token
        page = client.list_objects_v2(**kwargs)
        for obj in page.get("Contents", []):
            yield obj["Key"], obj["Size"]
        if not page.get("IsTruncated"):
            return
        token = page.get("NextContinuationToken")


def section_of(db, key: str) -> str:
    if key.startswith(("images/", "videos/")):
        from routers.s3_media import get_media_usage
        usage = get_media_usage(s3_service.get_file_url(key), db)
        for name, rows in usage.items():
            if rows:
                return SECTION_BY_USAGE.get(name, "Other")
        return "Thumbnails" if key.endswith("_thumb.jpg") else "Unused"
    return site_media_store.section_for(key)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--dry-run", action="store_true", help="say what would move, move nothing")
    parser.add_argument("--delete-from-server", action="store_true",
                        help="after a verified copy, delete the MinIO object")
    args = parser.parse_args()

    if not drive_client.is_enabled():
        print("Drive is not configured (GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON, GOOGLE_DRIVE_SHARED_DRIVE_ID).")
        return 2

    import database
    from models import ProposalReportAttachment
    db = database.SessionLocal()
    moved = skipped = kept_private = failed = deleted = 0
    total_bytes = 0
    try:
        project_files = {k for (k,) in db.query(ProposalReportAttachment.object_key)
                         .filter(ProposalReportAttachment.object_key.isnot(None)).all()}
        for key, size in minio_keys():
            if not site_media_store.is_site_key(key) or key in project_files:
                kept_private += 1
                continue
            row = site_media_store.lookup(key)
            if row is None:
                section = section_of(db, key)
                if args.dry_run:
                    print("would move %-60s -> Website/%s (%d bytes)" % (key, section, size))
                    moved += 1
                    total_bytes += size
                    continue
                data = s3_service.get_s3_client().get_object(
                    Bucket=s3_service.S3_BUCKET_NAME, Key=key)["Body"].read()
                info = s3_service.get_s3_client().head_object(
                    Bucket=s3_service.S3_BUCKET_NAME, Key=key)
                try:
                    row = site_media_store.put(key, data, info.get("ContentType"), section=section)
                except Exception as exc:
                    print("FAILED  %s: %s" % (key, exc))
                    failed += 1
                    continue
                if row.size_bytes != len(data):
                    print("MISMATCH %s: Drive holds %d bytes, MinIO %d" % (key, row.size_bytes, len(data)))
                    failed += 1
                    continue
                print("moved   %-60s -> Website/%s" % (key, section))
                moved += 1
                total_bytes += len(data)
            else:
                skipped += 1
            if args.delete_from_server and not args.dry_run and row is not None:
                s3_service.get_s3_client().delete_object(Bucket=s3_service.S3_BUCKET_NAME, Key=key)
                deleted += 1
    finally:
        db.close()

    print("\n%s %d files (%.1f MB), %d already in Drive, %d private files kept on the server, "
          "%d failed%s." % ("Would move" if args.dry_run else "Moved", moved, total_bytes / 1048576,
                            skipped, kept_private, failed,
                            ", %d deleted from the server" % deleted if deleted else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
