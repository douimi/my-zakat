"""Site → Drive: copy what the site holds for a project into its Drive folder.

Run by the worker every two minutes (marketing/queue.py: sync_site_to_drive).
Each pass, bounded so one slow pass never piles onto the next:

  1. closes resumable uploads whose Drive session can no longer be resumed;
  2. creates folders for approved-or-later projects that have none yet;
  2b. keeps folders in the layout "1. Partner projects / 2. Donation appeals /
     3. Website", renaming a folder when its project's name changes
     (drive_folders.reorganise: only folders whose name or place differs);
  3. copies media library assets filed under a project into its
     "Photos & videos" folder — the original when one was kept (it is private
     and stays private: the Shared Drive is closed to links and outsiders),
     the web copy for assets uploaded before originals were kept;
  4. snapshots each issued funding agreement into "Agreement".

Between 2b and 3 it also queues the photos and videos of folders staff made
by hand in the Drive's root and an admin filed under a project
(drive_filing.scan_pending), for media_imports.py to bring into the library.

The database records each Drive id as soon as the copy exists, so a pass that
is interrupted simply continues next time. Everything is a no-op when Drive is
not configured.
"""
from __future__ import annotations

import logging
from typing import Optional

from sqlalchemy.orm import Session

import drive_client
import drive_folders
import drive_uploads
import log_events as ev
import s3_service
from logging_config import get_logger
from sqlalchemy import or_

from models import MediaAsset, ProjectProposal, ProposalAgreement

logger = get_logger(__name__)

ASSETS_PER_PASS = 10
AGREEMENTS_PER_PASS = 5


def is_report_file(db: Session, file_id: str) -> bool:
    """A report attachment's Drive file: evidence, never moved or trashed
    because a media asset made from it was refiled or deleted."""
    from models import ProposalReportAttachment
    return db.query(ProposalReportAttachment.id).filter(
        ProposalReportAttachment.drive_file_id == file_id).first() is not None


def is_kept_file(db: Session, file_id: str) -> bool:
    """A Drive file the site must leave where it is: a report attachment, or a
    photo or video found in a folder staff made by hand and filed
    (drive_filing.py) -- their folder, their original, never moved or trashed
    because the media asset made from it was refiled or deleted."""
    from models import MediaImport
    if is_report_file(db, file_id):
        return True
    return db.query(MediaImport.id).filter(
        MediaImport.drive_file_id == file_id,
        MediaImport.source == "drive_folder").first() is not None


def trash_quietly(file_id: str, db: Optional[Session] = None, **context) -> bool:
    """Put a file in the Drive trash; log instead of raising."""
    if not file_id or not drive_client.is_enabled():
        return False
    if db is not None and is_kept_file(db, file_id):
        return False
    try:
        drive_client.get_client().trash(file_id)
        return True
    except Exception as exc:
        logger.event(ev.DRIVE_SYNC_FAILED, "could not move a file to the Drive trash",
                     level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, drive_file_id=file_id, **context)
        return False


def follow_refile(db: Session, asset: MediaAsset) -> None:
    """After an asset changed project: move its Drive copy along, or let go of it.

    Moved into the new project's folder when there is one. Filed under no
    project, or if the move fails, the copy is trashed and the id cleared, and
    the next pass copies it afresh wherever it now belongs.
    """
    if not asset.drive_file_id or not drive_client.is_enabled():
        return
    if is_kept_file(db, asset.drive_file_id):
        return          # stays in its report's (or staff's own) folder
    try:
        target = drive_folders.media_folder_for(db, asset)
        if target:
            drive_client.get_client().move(asset.drive_file_id, target)
            return
    except Exception as exc:
        logger.event(ev.DRIVE_SYNC_FAILED, "could not move a media file between Drive folders",
                     level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, asset_id=asset.id)
    trash_quietly(asset.drive_file_id, asset_id=asset.id)
    asset.drive_file_id = None
    asset.drive_md5 = None
    db.commit()


def _asset_bytes(asset: MediaAsset) -> tuple[Optional[bytes], str]:
    """The best copy the site holds: the original if kept, else the web copy."""
    if asset.original_key:
        data = s3_service.download_file(asset.original_key)
        if data:
            return data, asset.original_content_type or asset.content_type
    return s3_service.download_file(asset.object_key), asset.content_type


def mirror_assets(db: Session, limit: int = ASSETS_PER_PASS, start_after: int = 0) -> int:
    """Copy filed media without a Drive copy into their project folders.

    `start_after` lets a caller walk the whole backlog in id order, so files
    that keep failing cannot hold back the ones after them.
    """
    # Filed under a proposal that has folders, or under a fundraising project
    # (whose folder is created on first use).
    with_folder = (db.query(ProjectProposal.id)
                   .filter(ProjectProposal.status.in_(drive_folders.FOLDER_STATUSES)))
    assets = (
        db.query(MediaAsset)
        .filter(MediaAsset.drive_file_id.is_(None))
        .filter(MediaAsset.id > start_after)
        .filter(or_(MediaAsset.project_id.in_(with_folder),
                    MediaAsset.fundraising_project_id.isnot(None)))
        .order_by(MediaAsset.id.asc())
        .limit(limit)
        .all()
    )
    copied = 0
    client = drive_client.get_client()
    for asset in assets:
        try:
            folder_id = drive_folders.media_folder_for(db, asset)
            if not folder_id:
                continue
            data, content_type = _asset_bytes(asset)
            if not data:
                logger.event(ev.DRIVE_SYNC_FAILED, "a media file to copy into Drive is missing from storage",
                             level=logging.WARNING, outcome=ev.OUTCOME_FAILURE,
                             reason=ev.REASON_UNEXPECTED, asset_id=asset.id)
                continue
            file = client.upload_bytes(
                name=asset.filename, parent_id=folder_id, content_type=content_type,
                data=data, app_properties={"myzakat": "1", "kind": "media_asset",
                                           "asset_id": str(asset.id)})
            asset.drive_file_id = file["id"]
            asset.drive_md5 = file.get("md5Checksum")
            db.commit()
            copied += 1
            logger.event(ev.DRIVE_MIRRORED, "a media file was copied into its project's Drive folder",
                         outcome=ev.OUTCOME_SUCCESS, asset_id=asset.id,
                         proposal_id=asset.project_id,
                         fundraising_project_id=asset.fundraising_project_id, size_bytes=len(data))
        except Exception as exc:
            db.rollback()
            logger.event(ev.DRIVE_SYNC_FAILED, "could not copy a media file into Drive",
                         level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                         reason=ev.REASON_DRIVE_ERROR, asset_id=asset.id)
    return copied


def mirror_agreements(db: Session, limit: int = AGREEMENTS_PER_PASS, start_after: int = 0) -> int:
    """Snapshot issued agreements into their project's "Agreement" folder.

    The agreement is rendered on demand and never stored by the site; the copy
    in Drive is the record of what went out. Taken once, at first issue.
    """
    from agreement_pdf import render_agreement_pdf, safe_slug

    agreements = (
        db.query(ProposalAgreement)
        .filter(ProposalAgreement.issued_at.isnot(None))
        .filter(ProposalAgreement.drive_file_id.is_(None))
        .filter(ProposalAgreement.id > start_after)
        .order_by(ProposalAgreement.id.asc())
        .limit(limit)
        .all()
    )
    copied = 0
    client = drive_client.get_client()
    for agreement in agreements:
        try:
            dossier = (db.query(ProjectProposal)
                       .filter(ProjectProposal.id == agreement.proposal_id).first())
            if dossier is None:
                continue
            drive_folders.ensure_project_folders(db, dossier)
            pdf = render_agreement_pdf(agreement)
            name = "agreement-project-%s-%s.pdf" % (dossier.id, safe_slug(agreement.project_title))
            file = client.upload_bytes(
                name=name, parent_id=dossier.drive_agreement_folder_id,
                content_type="application/pdf", data=pdf,
                app_properties={"myzakat": "1", "kind": "agreement",
                                "proposal_id": str(dossier.id)})
            agreement.drive_file_id = file["id"]
            db.commit()
            copied += 1
            logger.event(ev.DRIVE_MIRRORED, "an issued agreement was saved into Drive",
                         outcome=ev.OUTCOME_SUCCESS, proposal_id=dossier.id,
                         agreement_id=agreement.id)
        except Exception as exc:
            db.rollback()
            logger.event(ev.DRIVE_SYNC_FAILED, "could not save an agreement into Drive",
                         level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                         reason=ev.REASON_DRIVE_ERROR, agreement_id=agreement.id)
    return copied


def run_pass(db: Session) -> dict:
    """One worker pass. Returns what it did, for the worker's log line."""
    if not drive_client.is_enabled():
        return {}
    counts = {"expired_uploads": drive_uploads.expire_stale(db)}
    try:
        counts["folders"] = drive_folders.provision_missing(db)
    except Exception as exc:
        db.rollback()
        logger.event(ev.DRIVE_SYNC_FAILED, "could not create project folders in Drive",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR)
        return counts  # Drive is likely down; the copies below would fail too.
    counts["reorganised"] = drive_folders.reorganise(db)
    try:
        import drive_filing
        counts["filed_folders"] = drive_filing.scan_pending(db)
    except Exception as exc:
        db.rollback()
        logger.event(ev.DRIVE_SYNC_FAILED, "could not queue the photos of filed Drive folders",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR)
    counts["assets"] = mirror_assets(db)
    counts["agreements"] = mirror_agreements(db)
    return counts
