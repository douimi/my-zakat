"""Drive folders for partner projects and donation appeals, remembered by id.

    <root>/
      1. Projects/                          ← every project, both kinds side by side
        P3 — Winter blankets/               ← a donation appeal (fundraising project)
          1. Agreement/
          2. Reports/
          3. Photos & videos/
        P7 — Water well, Khan Younis/       ← a partner project (project proposal)
          1. Agreement/
          2. Reports/
            Report 1/
          3. Photos & videos/
      2. Website/                           ← site_media_store.py

P7 is the project number (project_codes.py), one sequence shared by both
kinds since layout 4 (2026-12-23); the name after it is the row's
drive_title when set, else the project name or appeal title. Layout 3 named
folders by each table's id (P-0007, A-0003); layout 2 (2026-12-21, morning)
had one folder per kind. The worker renames and moves the folders by id, and
trashes layout 2's emptied category folders.

Everything here is idempotent: each function creates only what is missing and
records the new ids on the row, so it is safe to call from the approval
request, from the worker's catch-up cron and from an upload, in any order and
as often as needed. Ids, never names, are what the site follows afterwards, so
a folder renamed or moved in Drive keeps working, and the worker can itself
rename and move folders into the layout above (reorganise()).

These functions raise drive_client.DriveError when Drive fails; callers decide
whether that is fatal (an upload) or merely logged (an approval). reorganise()
alone never raises: it is a worker step.
"""
from __future__ import annotations

import hashlib
import logging
import re
from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import drive_client
import log_events as ev
from logging_config import get_logger
from models import (
    DrivePath, FundraisingProject, MediaAsset, ProjectProposal, ProposalReport, ProposalVersion,
)
import project_codes
from project_codes import project_code

logger = get_logger(__name__)

# The one top-level folder for every project, created once in the root (the
# owner's choice, 2026-12-21: partner projects and donation appeals side by
# side, sorted by their project numbers, P1, P2…). Its id lives in
# drive_paths under this key, beside the website's folders (keyed by path).
PROJECTS_KEY = "category/projects"
CATEGORY_FOLDER_NAMES = {
    PROJECTS_KEY: "1. Projects",
}
# Layout 2 had one folder per kind. Kept to retire them: once every project
# folder has left it, an empty one is moved to the Drive trash.
PARTNER_PROJECTS_KEY = "category/partner-projects"
DONATION_APPEALS_KEY = "category/donation-appeals"
LEGACY_CATEGORY_FOLDER_NAMES = {
    PARTNER_PROJECTS_KEY: "1. Partner projects",
    DONATION_APPEALS_KEY: "2. Donation appeals",
}

# A project's subfolders, numbered in the order the work happens. Both kinds
# have the same three since layout 4; the columns have the same names on both
# tables.
AGREEMENT_FOLDER_NAME = "1. Agreement"
REPORTS_FOLDER_NAME = "2. Reports"
PROJECT_MEDIA_FOLDER_NAME = "3. Photos & videos"
PROJECT_SUBFOLDERS = (
    ("drive_agreement_folder_id", AGREEMENT_FOLDER_NAME, "agreement"),
    ("drive_reports_folder_id", REPORTS_FOLDER_NAME, "reports"),
    ("drive_media_folder_id", PROJECT_MEDIA_FOLDER_NAME, "media"),
)
# A donation appeal's only subfolder before layout 4. Renamed by the worker;
# still recognised by name when staff file a folder they made (drive_filing).
LEGACY_APPEAL_MEDIA_FOLDER_NAME = "Photos & videos"

MAX_NAME_LENGTH = 120

# Part of every layout signature: bump it when the convention changes and the
# worker re-applies names and places to every folder, a few per pass.
LAYOUT_VERSION = "4"

# Folders reorganised per kind (projects, appeals) per worker pass. A project
# costs about five Drive calls (read, move/rename, three subfolder renames);
# an appeal up to two more the first time (its two new subfolders).
REORGANISE_PER_PASS = 10

# Statuses from approval onwards: the projects that get a folder (and a
# project number). Mirrors the media library's FILEABLE_STATUSES, which is when
# a project starts producing photos, reports and an agreement.
FOLDER_STATUSES = project_codes.NUMBERED_PROPOSAL_STATUSES


# ── Names ─────────────────────────────────────────────────────────────

_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
# Characters Drive for desktop cannot write on Windows (or that read as a path).
_TO_HYPHEN = re.compile(r"[/\\:|]")
_DROPPED = re.compile(r'[*?"<>]')


def clean_name(text: Optional[str]) -> str:
    """A project name made safe for a folder name: one line, no characters a
    Windows sync client refuses, no leading or trailing dots or hyphens."""
    text = _CONTROL.sub(" ", text or "")
    text = _TO_HYPHEN.sub("-", text)
    text = _DROPPED.sub("", text)
    text = " ".join(text.split())
    text = re.sub(r"-{2,}", "-", text)
    return text.strip(" .-")


def folder_label(code: Optional[str], name: Optional[str]) -> str:
    """"P7 — Water well", or just the code without a name (just the name
    without a code); ≤ MAX_NAME_LENGTH."""
    name = clean_name(name)
    if not code:
        label = name
    else:
        label = f"{code} — {name}" if name else code
    if len(label) > MAX_NAME_LENGTH:
        label = label[:MAX_NAME_LENGTH].rstrip(" .-—")
    return label


def project_folder_name(dossier: ProjectProposal, project_name: Optional[str]) -> str:
    """"P7 — <drive_title, else the project name>"."""
    return folder_label(project_code(dossier), dossier.drive_title or project_name)


def fundraising_folder_name(project: FundraisingProject) -> str:
    """"P3 — <drive_title, else the appeal's title>"."""
    return folder_label(project_code(project), project.drive_title or project.title)


def layout_signature(parent_id: str, name: str) -> str:
    """What a folder's name and place should be, as a hash stored on its row,
    so a pass knows without asking Drive which folders need work."""
    raw = "\n".join((LAYOUT_VERSION, parent_id or "", name or ""))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _project_name(db: Session, dossier: ProjectProposal) -> Optional[str]:
    import proposal_service
    version = proposal_service.current_version(db, dossier)
    return version.project_name if version is not None else None


# ── Category folders ──────────────────────────────────────────────────

def projects_folder(db: Session) -> str:
    """The id of "1. Projects", where every project and appeal folder lives."""
    return category_folder(db, PROJECTS_KEY)


def category_folder(db: Session, key: str) -> str:
    """The id of a top-level category folder ("1. Projects"), made once.

    Found by its stored id; failing that, by name in the root (an earlier
    attempt created it but could not record it); failing that, created.
    """
    row = db.query(DrivePath).filter(DrivePath.path == key).first()
    if row is not None:
        return row.folder_id
    name = CATEGORY_FOLDER_NAMES[key]
    root = drive_client.root_folder_id()
    client = drive_client.get_client()
    found = client.find_folder(name, root)
    if found is not None:
        folder_id, created = found["id"], False
    else:
        folder_id = client.create_folder(
            name, root, app_properties={"myzakat": "1", "role": "category", "category": key})["id"]
        created = True
    db.add(DrivePath(path=key, folder_id=folder_id, name_applied=layout_signature(root, name)))
    try:
        db.commit()
    except IntegrityError:
        # Another process recorded it first: use theirs, drop ours.
        db.rollback()
        row = db.query(DrivePath).filter(DrivePath.path == key).first()
        if row is None:
            raise
        if created and row.folder_id != folder_id:
            try:
                client.trash(folder_id)
            except Exception:
                pass
        return row.folder_id
    if created:
        logger.event(ev.DRIVE_FOLDER_CREATED, "a category folder was created in Drive",
                     folder="category", category=key)
    return folder_id


# ── Creating folders ──────────────────────────────────────────────────

def ensure_project_folders(db: Session, dossier: ProjectProposal) -> ProjectProposal:
    """Create the project's folder and its three subfolders, whichever are missing."""
    client = drive_client.get_client()
    changed = False
    tag = {"myzakat": "1", "proposal_id": str(dossier.id)}

    if not dossier.drive_folder_id:
        # A project with a folder is a project: it has a number, which starts
        # the folder's name. Normally given at approval already.
        if dossier.project_no is None:
            project_codes.ensure_project_no(db, dossier)
            changed = True
        parent = projects_folder(db)
        name = project_folder_name(dossier, _project_name(db, dossier))
        folder = client.create_folder(name, parent, app_properties={**tag, "role": "project"})
        dossier.drive_folder_id = folder["id"]
        dossier.drive_folder_applied = layout_signature(parent, name)
        changed = True
        logger.event(ev.DRIVE_FOLDER_CREATED, "a project folder was created in Drive",
                     proposal_id=dossier.id, code=project_code(dossier),
                     folder="project")

    if _ensure_subfolders(client, dossier, tag):
        changed = True

    if changed:
        db.commit()
        db.refresh(dossier)
    return dossier


def ensure_report_folder(db: Session, dossier: ProjectProposal,
                         report: ProposalReport) -> str:
    """The id of `2. Reports/Report N`, creating it (and its parents) if needed."""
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
    First gives a project number to any project that slipped through
    (project_codes.number_missing): the folder's name starts with it.
    """
    project_codes.number_missing(db)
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


def _ensure_subfolders(client, record, tag: dict) -> bool:
    """Give the record whichever of the three subfolders it lacks. True if any.

    A subfolder of that name already in the project's folder (staff, or the
    2026-12-23 hand reorganisation, made it) is adopted rather than doubled.
    """
    changed = False
    for column, name, role in PROJECT_SUBFOLDERS:
        if not getattr(record, column):
            found = client.find_folder(name, record.drive_folder_id)
            folder = found or client.create_folder(name, record.drive_folder_id,
                                                   app_properties={**tag, "role": role})
            setattr(record, column, folder["id"])
            changed = True
    return changed


def ensure_fundraising_folders(db: Session, project: FundraisingProject) -> FundraisingProject:
    """Create a donation appeal's folder and its three subfolders, whichever are missing."""
    client = drive_client.get_client()
    tag = {"myzakat": "1", "fundraising_project_id": str(project.id)}
    changed = False
    if not project.drive_folder_id:
        if project.project_no is None:      # normally given at creation
            project_codes.ensure_project_no(db, project)
            changed = True
        parent = projects_folder(db)
        name = fundraising_folder_name(project)
        folder = client.create_folder(name, parent, app_properties={**tag, "role": "fundraising"})
        project.drive_folder_id = folder["id"]
        project.drive_folder_applied = layout_signature(parent, name)
        changed = True
        logger.event(ev.DRIVE_FOLDER_CREATED, "a fundraising project folder was created in Drive",
                     fundraising_project_id=project.id, code=project_code(project),
                     folder="fundraising")
    if _ensure_subfolders(client, project, tag):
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


# ── Keeping existing folders in the layout (worker) ───────────────────

# Where each kind's last pass stopped, so folders that keep failing cannot
# hold back the ones after them. Per worker process; losing it costs nothing.
_cursors: dict[str, int] = {}


def _due(pending: list, kind: str, limit: int) -> list:
    """Up to `limit` of `pending` (sorted by id), starting after the cursor."""
    after = _cursors.get(kind, 0)
    ordered = ([p for p in pending if p[0].id > after]
               + [p for p in pending if p[0].id <= after])
    return ordered[:limit]


def _place(client, folder_id: str, parent_id: str, name: str) -> tuple[bool, bool]:
    """Put a folder in `parent_id` under `name`, in at most one update.

    Returns (moved, renamed). Read first: a Shared Drive item has one parent,
    which has to be named to be removed, and nothing is written when the
    folder already stands where and as it should.
    """
    meta = client.get_file(folder_id)
    parents = meta.get("parents") or []
    moved = parents != [parent_id]
    renamed = meta.get("name") != name
    if moved or renamed:
        client.update_file(
            folder_id, name=name if renamed else None,
            add_parent=parent_id if moved else None,
            remove_parents=[p for p in parents if p != parent_id] if moved else None)
    return moved, renamed


def _log_placed(moved: bool, renamed: bool, message: str, **fields) -> None:
    logger.event(ev.DRIVE_FOLDER_MOVED if moved else ev.DRIVE_FOLDER_RENAMED, message,
                 outcome=ev.OUTCOME_SUCCESS, moved=moved, renamed=renamed, **fields)


def _log_failed(exc: Exception, message: str, **fields) -> None:
    logger.event(ev.DRIVE_SYNC_FAILED, message, level=logging.WARNING, exc=exc,
                 outcome=ev.OUTCOME_FAILURE, reason=ev.REASON_DRIVE_ERROR, **fields)


def _give_numbers(db: Session) -> int:
    """Number the projects that slipped through: their folder names start with it."""
    project_codes.number_missing(db)
    return 0


def _reorganise_categories(db: Session) -> int:
    for key in CATEGORY_FOLDER_NAMES:
        category_folder(db, key)
    return 0


def _all_settled(db: Session) -> bool:
    """No project or appeal folder still waits to be put in the current layout."""
    parent = projects_folder(db)
    for project in (db.query(FundraisingProject)
                    .filter(FundraisingProject.drive_folder_id.isnot(None)).all()):
        if project.drive_folder_applied != layout_signature(parent, fundraising_folder_name(project)):
            return False
    for dossier in (db.query(ProjectProposal)
                    .filter(ProjectProposal.drive_folder_id.isnot(None)).all()):
        if dossier.drive_folder_applied != layout_signature(
                parent, project_folder_name(dossier, _project_name(db, dossier))):
            return False
    return True


def _retire_legacy_categories(db: Session) -> int:
    """Trash "1. Partner projects" / "2. Donation appeals" once they are empty.

    Only after every project folder has moved to "1. Projects", and only if
    nothing is left inside (staff may have put something there by hand: then
    the folder stays, and stays off the "Drive folders to file" list).
    """
    rows = (db.query(DrivePath)
            .filter(DrivePath.path.in_(list(LEGACY_CATEGORY_FOLDER_NAMES))).all())
    if not rows or not _all_settled(db):
        return 0
    client = drive_client.get_client()
    retired = 0
    for row in rows:
        try:
            if client.list_folder(row.folder_id, limit=1):
                continue
            client.trash(row.folder_id)
            db.delete(row)
            db.commit()
        except Exception as exc:
            db.rollback()
            _log_failed(exc, "could not retire an old category folder in Drive",
                        folder="category", category=row.path)
            continue
        retired += 1
        _log_placed(False, True, "an emptied old category folder was moved to the Drive trash",
                    folder="category", category=row.path)
    return retired


def _reorganise_website(db: Session) -> int:
    """The website's top folder ("Website", then "3. Website") becomes "2. Website".

    Its id is kept, so site_media_store, which walks drive_paths by path,
    keeps filing into the same tree.
    """
    import site_media_store

    row = (db.query(DrivePath)
           .filter(DrivePath.path == site_media_store.WEBSITE_FOLDER).first())
    if row is None:
        site_media_store.folder_for(db, "")     # created in place, as "2. Website"
        return 0
    root = drive_client.root_folder_id()
    name = site_media_store.WEBSITE_FOLDER_NAME
    signature = layout_signature(root, name)
    if row.name_applied == signature:
        return 0
    try:
        moved, renamed = _place(drive_client.get_client(), row.folder_id, root, name)
        row.name_applied = signature
        db.commit()
    except Exception as exc:
        db.rollback()
        _log_failed(exc, "could not rename the website's folder in Drive", folder="website")
        return 0
    _log_placed(moved, renamed, "the website's folder was put in the Drive layout",
                folder="website")
    return 1


def _reorganise_projects(db: Session, limit: int) -> int:
    rows = (
        db.query(ProjectProposal, ProposalVersion.project_name)
        .outerjoin(ProposalVersion, ProposalVersion.id == ProjectProposal.current_version_id)
        .filter(ProjectProposal.drive_folder_id.isnot(None))
        .order_by(ProjectProposal.id.asc())
        .all()
    )
    if not rows:
        return 0
    parent = projects_folder(db)
    pending = []
    for dossier, project_name in rows:
        if dossier.project_no is None:
            continue        # numbered first (_give_numbers); never renamed without one
        if dossier.current_version_id is None:
            project_name = _project_name(db, dossier)
        name = project_folder_name(dossier, project_name)
        signature = layout_signature(parent, name)
        if dossier.drive_folder_applied != signature:
            pending.append((dossier, name, signature))

    client = drive_client.get_client()
    done = 0
    for dossier, name, signature in _due(pending, "project", limit):
        proposal_id = dossier.id
        code = project_code(dossier)
        _cursors["project"] = proposal_id
        try:
            moved, renamed = _place(client, dossier.drive_folder_id, parent, name)
            for column, subfolder_name, _role in PROJECT_SUBFOLDERS:
                if getattr(dossier, column):
                    client.rename(getattr(dossier, column), subfolder_name)
            dossier.drive_folder_applied = signature
            db.commit()
        except Exception as exc:
            db.rollback()
            _log_failed(exc, "could not put a project folder in the Drive layout",
                        folder="project", proposal_id=proposal_id)
            continue
        done += 1
        _log_placed(moved, renamed, "a project folder was put in the Drive layout",
                    folder="project", proposal_id=proposal_id, code=code)
    return done


def _reorganise_appeals(db: Session, limit: int) -> int:
    rows = (db.query(FundraisingProject)
            .filter(FundraisingProject.drive_folder_id.isnot(None))
            .order_by(FundraisingProject.id.asc())
            .all())
    if not rows:
        return 0
    parent = projects_folder(db)
    pending = []
    for project in rows:
        if project.project_no is None:
            continue        # numbered first (_give_numbers); never renamed without one
        name = fundraising_folder_name(project)
        signature = layout_signature(parent, name)
        if project.drive_folder_applied != signature:
            pending.append((project, name, signature))

    client = drive_client.get_client()
    done = 0
    for project, name, signature in _due(pending, "fundraising", limit):
        project_id = project.id
        code = project_code(project)
        _cursors["fundraising"] = project_id
        tag = {"myzakat": "1", "fundraising_project_id": str(project_id)}
        try:
            moved, renamed = _place(client, project.drive_folder_id, parent, name)
            # Its subfolders as a partner project's: "Photos & videos" becomes
            # "3. Photos & videos", and the two it never had are made.
            for column, subfolder_name, _role in PROJECT_SUBFOLDERS:
                if getattr(project, column):
                    client.rename(getattr(project, column), subfolder_name)
            _ensure_subfolders(client, project, tag)
            project.drive_folder_applied = signature
            db.commit()
        except Exception as exc:
            db.rollback()
            _log_failed(exc, "could not put a fundraising project folder in the Drive layout",
                        folder="fundraising", fundraising_project_id=project_id)
            continue
        done += 1
        _log_placed(moved, renamed, "a fundraising project folder was put in the Drive layout",
                    folder="fundraising", fundraising_project_id=project_id, code=code)
    return done


def reorganise(db: Session, limit: int = REORGANISE_PER_PASS) -> int:
    """One worker step: keep every folder in the layout and its name current.

    Gives a project number to any project with a folder and no number (the
    name starts with it); creates the category folder once; moves each
    project and appeal folder under it and renames it (and its subfolders,
    creating an appeal's missing ones) to the convention; renames the
    website's folder; and afterwards renames a folder whose project name,
    appeal title or drive_title changed. Only rows whose stored layout
    signature differs from the expected one are touched, at most `limit` per
    kind per pass. A failure is logged and retried next pass; never raises.
    Returns how many folders were put in place.
    """
    if not drive_client.is_enabled():
        return 0
    done = 0
    for what, step in (
        ("numbers", lambda: _give_numbers(db)),
        ("categories", lambda: _reorganise_categories(db)),
        ("website", lambda: _reorganise_website(db)),
        ("projects", lambda: _reorganise_projects(db, limit)),
        ("appeals", lambda: _reorganise_appeals(db, limit)),
        ("retire", lambda: _retire_legacy_categories(db)),
    ):
        try:
            done += step()
        except Exception as exc:
            db.rollback()
            _log_failed(exc, "could not sort Drive folders into the layout", step=what)
    return done
