"""Move the website's existing media from MinIO into Google Drive.

    cd backend && python scripts/move_site_media_to_drive.py --dry-run
    cd backend && python scripts/move_site_media_to_drive.py
    cd backend && python scripts/move_site_media_to_drive.py --delete-from-server

Copies every website media object still in MinIO into Drive, under
Website/<section>, and records it in drive_objects; from then on the site reads
it from Drive. URLs do not change, so nothing on the site moves.

The section of a legacy `images/…` or `videos/…` file is found by looking for
its name in every text column of the database (stories, events, gallery,
fundraising projects, urgent needs, campaigns, email templates, rich-text
bodies, …). A file found nowhere goes to "Website/Not linked - check before
deleting": not linked by any content the database holds, but possibly by an
older email or an outside page, so staff should look before removing it.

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

# Table holding a reference -> the section folder the file goes in. The first
# table found in this order wins, so a file used by a slide and a story lands
# with the slideshow.
SECTION_BY_TABLE = {
    "slideshow_slides": "Slideshow",
    "gallery_items": "Gallery",
    "stories": "Stories",
    "events": "Events",
    "programs": "Programs",
    "program_categories": "Program categories",
    "testimonials": "Testimonials",
    "fundraising_projects": "Fundraising projects",
    "urgent_needs": "Urgent needs",
    "campaigns": "Campaigns",
    "press_releases": "Press releases",
    "settings": "Site settings",
    "email_templates": "Emails",
    "email_template_versions": "Emails",
    "marketing_campaigns": "Emails",
}
NOT_LINKED = "Not linked - check before deleting"

# Tables that mention files without showing them on the site: the media
# library's own index (every legacy file was backfilled into it), Drive
# bookkeeping, and the record of mail already sent or received.
IGNORED_TABLES = {
    "media_assets", "drive_objects", "drive_uploads", "drive_paths", "drive_sync_state",
    "email_outbox", "email_events", "mail_messages", "mail_threads",
    "proposal_report_attachments",
}


def text_values_by_table(db):
    """Every non-empty text value in the database, grouped by table."""
    from sqlalchemy import String, Text, JSON, select
    from database import Base
    import models  # noqa: F401  registers every table on Base.metadata

    out = {}
    for table in Base.metadata.sorted_tables:
        if table.name in IGNORED_TABLES:
            continue
        columns = [c for c in table.columns
                   if isinstance(c.type, (String, Text, JSON)) or "JSON" in type(c.type).__name__]
        if not columns:
            continue
        values = []
        for row in db.execute(select(*columns)):
            values.extend(str(v) for v in row if v)
        if values:
            out[table.name] = values
    return out


def tables_using(name: str, corpus: dict) -> list:
    """The tables whose text mentions this file name (raw or URL-encoded)."""
    from urllib.parse import quote
    needles = {name, quote(name), quote(name, safe="")}
    return [table for table, values in corpus.items()
            if any(n in v for v in values for n in needles)]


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


def section_of(key: str, corpus: dict) -> str:
    if key.startswith(("images/", "videos/")):
        used_by = tables_using(key.rsplit("/", 1)[-1], corpus)
        for table, section in SECTION_BY_TABLE.items():
            if table in used_by:
                return section
        if used_by:
            return "Other"
        return "Thumbnails" if key.endswith("_thumb.jpg") else NOT_LINKED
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
        corpus = text_values_by_table(db)
        for key, size in minio_keys():
            if not site_media_store.is_site_key(key) or key in project_files:
                kept_private += 1
                continue
            row = site_media_store.lookup(key)
            if row is None:
                section = section_of(key, corpus)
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
