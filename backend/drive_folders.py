"""A Drive folder per project, created on demand and remembered by id.

    <root>/
      Project 7 — Water well, Khan Younis/
        Photos & videos/
        Reports/
          Report 1/
        Agreement/
      Fundraising 3 — Winter blankets/
        Photos & videos/

Everything here is idempotent: each function creates only what is missing and
records the new ids on the row, so it is safe to call from the approval
request, from the worker's catch-up cron and from an upload, in any order and
as often as needed. Ids, never names, are what the site follows afterwards, so
a folder renamed or moved by hand in Drive keeps working.

These functions raise drive_client.DriveError when Drive fails; callers decide
whether that is fatal (an upload) or merely logged (an approval).
"""
from __future__ import annotations

import logging
from typing import Optional

from sqlalchemy.orm import Session

import drive_client
import log_events as ev
from logging_config import get_logger
from models import FundraisingProject, MediaAsset, ProjectProposal, ProposalReport

logger = get_logger(__name__)

MEDIA_FOLDER_NAME = "Photos & videos"
REPORTS_FOLDER_NAME = "Reports"
AGREEMENT_FOLDER_NAME = "Agreement"
MAX_NAME_LENGTH = 120

# Statuses from approval onwards: the projects that get a folder. Mirrors the
# media library's FILEABLE_STATUSES, which is when a project starts producing
# photos, reports and an agreement.
FOLDER_STATUSES = frozenset({
    "approved", "funded", "report_submitted", "report_changes_requested", "completed",
})


def project_folder_name(dossier: ProjectProposal, project_name: Optional[str]) -> str:
    name = " ".join((project_name or "").split())
    label = f"Project {dossier.id}" + (f" — {name}" if name else "")
    return label[:MAX_NAME_LENGTH]


def _project_name(db: Session, dossier: ProjectProposal) -> Optional[str]:
    import proposal_service
    version = proposal_service.current_version(db, dossier)
    return version.project_name if version is not None else None


def ensure_project_folders(db: Session, dossier: ProjectProposal) -> ProjectProposal:
    """Create the project's folder and its three subfolders, whichever are missing."""
    client = drive_client.get_client()
    changed = False
    tag = {"myzakat": "1", "proposal_id": str(dossier.id)}

    if not dossier.drive_folder_id:
        folder = client.create_folder(
            project_folder_name(dossier, _project_name(db, dossier)),
            drive_client.root_folder_id(), app_properties={**tag, "role": "project"})
        dossier.drive_folder_id = folder["id"]
        changed = True
        logger.event(ev.DRIVE_FOLDER_CREATED, "a project folder was created in Drive",
                     proposal_id=dossier.id, folder="project")

    for column, name, role in (
        ("drive_media_folder_id", MEDIA_FOLDER_NAME, "media"),
        ("drive_reports_folder_id", REPORTS_FOLDER_NAME, "reports"),
        ("drive_agreement_folder_id", AGREEMENT_FOLDER_NAME, "agreement"),
    ):
        if not getattr(dossier, column):
            folder = client.create_folder(name, dossier.drive_folder_id,
                                          app_properties={**tag, "role": role})
            setattr(dossier, column, folder["id"])
            changed = True

    if changed:
        db.commit()
        db.refresh(dossier)
    return dossier


def ensure_report_folder(db: Session, dossier: ProjectProposal,
                         report: ProposalReport) -> str:
    """The id of `Reports/Report N`, creating it (and its parents) if needed."""
    if report.drive_folder_id:
        return report.drive_folder_id
    ensure_project_folders(db, dossier)
    folder = drive_client.get_client().create_folder(
        f"Report {report.report_no}", dossier.drive_reports_folder_id,
        app_properties={"myzakat": "1", "proposal_id": str(dossier.id),
                        "report_no": str(report.report_no), "role": "report"})
    report.drive_folder_id = folder["id"]
    db.commit()
    db.refresh(report)
    logger.event(ev.DRIVE_FOLDER_CREATED, "a report folder was created in Drive",
                 proposal_id=dossier.id, report_no=report.report_no, folder="report")
    return report.drive_folder_id


def provision_missing(db: Session, limit: int = 20) -> int:
    """Create folders for approved-or-later projects that have none yet.

    Covers projects approved before Drive was set up, and approvals during
    which Drive was unreachable. Bounded per run; the next run continues.
    """
    dossiers = (
        db.query(ProjectProposal)
        .filter(ProjectProposal.status.in_(FOLDER_STATUSES))
        .filter((ProjectProposal.drive_folder_id.is_(None))
                | (ProjectProposal.drive_media_folder_id.is_(None))
                | (ProjectProposal.drive_reports_folder_id.is_(None))
                | (ProjectProposal.drive_agreement_folder_id.is_(None)))
        .order_by(ProjectProposal.id.asc())
        .limit(limit)
        .all()
    )
    for dossier in dossiers:
        ensure_project_folders(db, dossier)
    return len(dossiers)


def provision_after_approval(proposal_id: int) -> None:
    """Background task run after an approval: folders now, not at the next cron.

    Own session, because it runs after the request's has closed. Never raises:
    the approval has already happened, and the worker cron retries.
    """
    if not drive_client.is_enabled():
        return
    from database import SessionLocal

    db = SessionLocal()
    try:
        dossier = db.query(ProjectProposal).filter(ProjectProposal.id == proposal_id).first()
        if dossier is not None and dossier.status in FOLDER_STATUSES:
            ensure_project_folders(db, dossier)
    except Exception as exc:
        db.rollback()
        logger.event(ev.DRIVE_SYNC_FAILED, "could not create the project's Drive folders",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                     reason=ev.REASON_DRIVE_ERROR, proposal_id=proposal_id)
    finally:
        db.close()


def fundraising_folder_name(project: FundraisingProject) -> str:
    name = " ".join((project.title or "").split())
    label = f"Fundraising {project.id}" + (f" — {name}" if name else "")
    return label[:MAX_NAME_LENGTH]


def ensure_fundraising_folders(db: Session, project: FundraisingProject) -> FundraisingProject:
    """Create a fundraising project's folder and its "Photos & videos", whichever are missing."""
    client = drive_client.get_client()
    tag = {"myzakat": "1", "fundraising_project_id": str(project.id)}
    changed = False
    if not project.drive_folder_id:
        folder = client.create_folder(fundraising_folder_name(project), drive_client.root_folder_id(),
                                      app_properties={**tag, "role": "fundraising"})
        project.drive_folder_id = folder["id"]
        changed = True
        logger.event(ev.DRIVE_FOLDER_CREATED, "a fundraising project folder was created in Drive",
                     fundraising_project_id=project.id, folder="fundraising")
    if not project.drive_media_folder_id:
        folder = client.create_folder(MEDIA_FOLDER_NAME, project.drive_folder_id,
                                      app_properties={**tag, "role": "media"})
        project.drive_media_folder_id = folder["id"]
        changed = True
    if changed:
        db.commit()
        db.refresh(project)
    return project


def media_folder_for(db: Session, asset: MediaAsset) -> Optional[str]:
    """The Drive folder an asset belongs in, or None if it has no project."""
    if asset.fundraising_project_id is not None:
        project = (db.query(FundraisingProject)
                   .filter(FundraisingProject.id == asset.fundraising_project_id).first())
        if project is None:
            return None
        if not project.drive_media_folder_id:
            ensure_fundraising_folders(db, project)
        return project.drive_media_folder_id
    if asset.project_id is None:
        return None
    dossier = db.query(ProjectProposal).filter(ProjectProposal.id == asset.project_id).first()
    if dossier is None:
        return None
    if not dossier.drive_media_folder_id:
        ensure_project_folders(db, dossier)
    return dossier.drive_media_folder_id
