"""Move every project's existing files into its Google Drive folder.

    cd backend && python scripts/move_project_files_to_drive.py --dry-run
    cd backend && python scripts/move_project_files_to_drive.py
    cd backend && python scripts/move_project_files_to_drive.py --delete-from-server

For every project from approval onwards, in this order:

  1. its folders (Project N — name / Photos & videos, Reports, Agreement);
  2. its completion-report attachments still on the server (receipts,
     invoices, photos, videos), into Reports/Report N;
  3. its photos and videos filed in the media library, into Photos & videos
     (the original when one was kept);
  4. its issued funding agreement, as a PDF, into Agreement.

Steps 1, 3 and 4 are also what the worker does by itself every two minutes, a
few files at a time; this script does all of it at once and says what it did.

Re-runnable: whatever is already in Drive is skipped. A report attachment
keeps its server copy unless --delete-from-server is given, which also makes
Drive the only place the site reads it from. Run that once the files have been
checked in Drive.

Run this BEFORE scripts/move_site_media_to_drive.py: attachments uploaded
before 2026-11-10 sit under images/<name> on the server, and must land in their
report's folder, not among the website's media.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import drive_client  # noqa: E402
import drive_folders  # noqa: E402
import drive_mirror  # noqa: E402
import s3_service  # noqa: E402
from models import (  # noqa: E402
    MediaAsset, ProjectProposal, ProposalAgreement, ProposalReport, ProposalReportAttachment,
)


def move_attachments(db, dry_run: bool, delete_from_server: bool) -> dict:
    counts = {"attachments": 0, "attachment_bytes": 0, "attachments_failed": 0,
              "attachments_deleted": 0}
    rows = (
        db.query(ProposalReportAttachment, ProposalReport, ProjectProposal)
        .join(ProposalReport, ProposalReport.id == ProposalReportAttachment.report_id)
        .join(ProjectProposal, ProjectProposal.id == ProposalReport.proposal_id)
        .filter(ProposalReportAttachment.object_key.isnot(None))
        .order_by(ProjectProposal.id, ProposalReport.report_no, ProposalReportAttachment.id)
        .all()
    )
    for attachment, report, dossier in rows:
        if not attachment.drive_file_id:
            label = "project %d, report %d: %s" % (dossier.id, report.report_no, attachment.filename)
            if dry_run:
                print("would move  %s (%d bytes)" % (label, attachment.size_bytes))
                counts["attachments"] += 1
                counts["attachment_bytes"] += attachment.size_bytes
                continue
            data = s3_service.download_file(attachment.object_key)
            if not data:
                print("MISSING     %s (not on the server: %s)" % (label, attachment.object_key))
                counts["attachments_failed"] += 1
                continue
            try:
                folder_id = drive_folders.ensure_report_folder(db, dossier, report)
                file = drive_client.get_client().upload_bytes(
                    name=attachment.filename, parent_id=folder_id,
                    content_type=attachment.content_type, data=data,
                    app_properties={"myzakat": "1", "kind": "report_attachment",
                                    "proposal_id": str(dossier.id),
                                    "report_no": str(report.report_no)})
            except Exception as exc:
                db.rollback()
                print("FAILED      %s: %s" % (label, exc))
                counts["attachments_failed"] += 1
                continue
            if int(file.get("size") or 0) != len(data):
                print("MISMATCH    %s: Drive holds %s bytes, the server %d"
                      % (label, file.get("size"), len(data)))
                counts["attachments_failed"] += 1
                continue
            attachment.drive_file_id = file["id"]
            db.commit()
            print("moved       %s" % label)
            counts["attachments"] += 1
            counts["attachment_bytes"] += len(data)
        if delete_from_server and not dry_run and attachment.drive_file_id:
            key = attachment.object_key
            # Drive first, then forget the server copy: the site now reads Drive.
            attachment.object_key = None
            db.commit()
            s3_service.get_s3_client().delete_object(Bucket=s3_service.S3_BUCKET_NAME, Key=key)
            counts["attachments_deleted"] += 1
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--dry-run", action="store_true", help="say what would move, move nothing")
    parser.add_argument("--delete-from-server", action="store_true",
                        help="remove the server copy of attachments already in Drive")
    args = parser.parse_args()

    if not drive_client.is_enabled():
        print("Drive is not configured (GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON, GOOGLE_DRIVE_SHARED_DRIVE_ID).")
        return 2

    import database
    db = database.SessionLocal()
    try:
        projects = (db.query(ProjectProposal)
                    .filter(ProjectProposal.status.in_(drive_folders.FOLDER_STATUSES))
                    .order_by(ProjectProposal.id).all())
        missing = [p for p in projects if not (p.drive_folder_id and p.drive_media_folder_id
                                               and p.drive_reports_folder_id
                                               and p.drive_agreement_folder_id)]
        print("%d projects from approval onwards, %d without their Drive folders yet."
              % (len(projects), len(missing)))
        if not args.dry_run:
            for dossier in missing:
                drive_folders.ensure_project_folders(db, dossier)
                print("folders     project %d" % dossier.id)

        counts = move_attachments(db, args.dry_run, args.delete_from_server)

        pending_media = (db.query(MediaAsset)
                         .join(ProjectProposal, ProjectProposal.id == MediaAsset.project_id)
                         .filter(MediaAsset.drive_file_id.is_(None))
                         .filter(ProjectProposal.status.in_(drive_folders.FOLDER_STATUSES))
                         .count())
        pending_agreements = (db.query(ProposalAgreement)
                              .filter(ProposalAgreement.issued_at.isnot(None))
                              .filter(ProposalAgreement.drive_file_id.is_(None)).count())
        media = agreements = 0
        if args.dry_run:
            print("would copy  %d media library files and %d agreements" % (pending_media, pending_agreements))
        else:
            # Walked by id, so a file that fails cannot hold back the rest.
            ids = [i for (i,) in db.query(MediaAsset.id)
                   .join(ProjectProposal, ProjectProposal.id == MediaAsset.project_id)
                   .filter(MediaAsset.drive_file_id.is_(None))
                   .filter(ProjectProposal.status.in_(drive_folders.FOLDER_STATUSES))
                   .order_by(MediaAsset.id).all()]
            for asset_id in ids:
                media += drive_mirror.mirror_assets(db, limit=1, start_after=asset_id - 1)
            agreement_ids = [i for (i,) in db.query(ProposalAgreement.id)
                             .filter(ProposalAgreement.issued_at.isnot(None))
                             .filter(ProposalAgreement.drive_file_id.is_(None))
                             .order_by(ProposalAgreement.id).all()]
            for agreement_id in agreement_ids:
                agreements += drive_mirror.mirror_agreements(db, limit=1, start_after=agreement_id - 1)
            print("copied      %d media library files, %d agreements" % (media, agreements))
    finally:
        db.close()

    print("\n%s %d report files (%.1f MB), %d failed%s; %d media library files and %d agreements %s."
          % ("Would move" if args.dry_run else "Moved", counts["attachments"],
             counts["attachment_bytes"] / 1048576, counts["attachments_failed"],
             ", %d deleted from the server" % counts["attachments_deleted"]
             if counts["attachments_deleted"] else "",
             pending_media if args.dry_run else media,
             pending_agreements if args.dry_run else agreements,
             "to copy" if args.dry_run else "copied"))
    return 1 if counts["attachments_failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
