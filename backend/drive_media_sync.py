"""Drive → site: the projects' Drive folders are the source of truth for their media.

Staff sort photos and videos in the Shared Drive. This module compares each
project's Drive folder with the media library and brings the site in line:

  new       a photo or video in a project's "Photos & videos" folder (or a
            folder staff made by hand and filed under it) that the site does
            not know yet is queued for import (media_imports.py). It arrives
            `submitted`: in the admin's review queue, never public on its own
            (the owner's rule, 2026-12-29).
  moved     a file the site knows now sits in ANOTHER project's media folder:
            the asset is refiled under that project, keeping its status. The
            placement is the Drive's; the review already happened.
  hidden    a file that has left every project folder (trashed, or put aside
            in "_To check") hides its asset: status set to `private`, nothing
            deleted, the old status kept in drive_hidden_status.
  restored  a hidden asset whose file is back in a project's media folder gets
            its old status back, under that project.

Files the site put in Drive itself (appProperties myzakat=1: copies of
uploads made on the site, drive_mirror.py) are never imported again. A file
anywhere in a project's folder counts as present, so report attachments in
"2. Reports" are never hidden; only the media folder decides moves and imports.

Safety: nothing is hidden when a folder could not be read completely, and a
pass that would hide more than HIDE_LIMIT_SHARE of the public media at once
holds those hides back and logs an error instead: that looks like a Drive
problem, not like staff tidying.

Runs in the worker every ten minutes (marketing/queue.py: sync_drive_media)
unless DRIVE_MEDIA_SYNC=off, and on demand from the admin (Projects → Drive
folders), which can show the plan before applying it.
"""
from __future__ import annotations

import logging
import os
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

import drive_client
import log_events as ev
from drive_filing import IMPORT_CAP, MAX_DEPTH, SCAN_FOLDERS_CAP, media_kind
from logging_config import get_logger
from models import DriveFolderFiling, FundraisingProject, MediaAsset, MediaImport, ProjectProposal

logger = get_logger(__name__)

IMPORT_SOURCE = "drive_sync"
# More than this share of the public media hidden in one pass looks like a
# Drive problem, not like staff tidying: those hides wait for a human.
HIDE_LIMIT_SHARE = 0.25
HIDE_LIMIT_MIN = 10
# Imports queued per pass, so one huge folder cannot flood the worker.
IMPORTS_PER_PASS = 200
VISIBLE = ("public", "submitted")


def is_enabled() -> bool:
    return drive_client.is_enabled() and os.getenv("DRIVE_MEDIA_SYNC", "on").lower() != "off"


# ── What the Drive holds ─────────────────────────────────────────────────

Ref = tuple[str, int]          # ("p", proposal id) | ("f", fundraising project id)


def ref_of(asset_or_import) -> Optional[Ref]:
    proposal = getattr(asset_or_import, "project_id", None) or getattr(asset_or_import, "proposal_id", None)
    if proposal:
        return ("p", proposal)
    if asset_or_import.fundraising_project_id:
        return ("f", asset_or_import.fundraising_project_id)
    return None


@dataclass
class Project:
    ref: Ref
    label: str
    folder_id: Optional[str]
    media_folder_id: Optional[str]
    extra_media_folders: list[str] = field(default_factory=list)   # filed hand-made folders


@dataclass
class Plan:
    """What a pass would do. Every list holds plain dicts, ready for the admin."""
    complete: bool = True
    problems: list[str] = field(default_factory=list)
    projects: int = 0
    files_seen: int = 0
    imports: list[dict] = field(default_factory=list)
    moves: list[dict] = field(default_factory=list)
    hides: list[dict] = field(default_factory=list)
    restores: list[dict] = field(default_factory=list)
    hides_held_back: bool = False

    def summary(self) -> dict:
        return {
            "complete": self.complete, "problems": self.problems, "projects": self.projects,
            "files_seen": self.files_seen, "imports": len(self.imports), "moves": len(self.moves),
            "hides": len(self.hides), "restores": len(self.restores),
            "hides_held_back": self.hides_held_back,
        }


def _projects(db: Session) -> list[Project]:
    """Every project with a Drive folder, with the hand-made folders filed under it."""
    import drive_folders  # local: keeps the worker's import of this module light

    filings: dict[Ref, list[str]] = {}
    for f in db.query(DriveFolderFiling).filter(DriveFolderFiling.status == "done").all():
        ref = ("p", f.proposal_id) if f.proposal_id else (("f", f.fundraising_project_id)
                                                          if f.fundraising_project_id else None)
        if ref:
            filings.setdefault(ref, []).append(f.folder_id)
    out: list[Project] = []
    for p in db.query(ProjectProposal).filter(ProjectProposal.drive_folder_id.isnot(None)).all():
        label = drive_folders.project_folder_name(p, drive_folders._project_name(db, p))
        out.append(Project(("p", p.id), label or "Project", p.drive_folder_id, p.drive_media_folder_id,
                           filings.get(("p", p.id), [])))
    for f in db.query(FundraisingProject).filter(FundraisingProject.drive_folder_id.isnot(None)).all():
        out.append(Project(("f", f.id), drive_folders.fundraising_folder_name(f) or "Appeal",
                           f.drive_folder_id, f.drive_media_folder_id, filings.get(("f", f.id), [])))
    return out


def _walk(client, roots: list[tuple[str, bool]]) -> tuple[list[tuple[dict, bool]], bool]:
    """Media files under each (folder, is_media) root: [(item, under a media folder)].

    A media folder inside a non-media root (the project's "3. Photos & videos"
    inside its folder) is passed as its own root and marks what is below it.
    Returns (files, complete).
    """
    media_roots = {fid for fid, is_media in roots if is_media}
    found: list[tuple[dict, bool]] = []
    queue = deque((fid, is_media, 0) for fid, is_media in roots)
    seen: set[str] = set()
    walked = 0
    complete = True
    while queue:
        folder_id, in_media, depth = queue.popleft()
        if folder_id in seen:
            continue
        seen.add(folder_id)
        walked += 1
        if walked > SCAN_FOLDERS_CAP:
            return found, False
        for item in client.list_folder(folder_id):
            if item.get("mimeType") == drive_client.FOLDER_MIME:
                if depth + 1 > MAX_DEPTH:
                    complete = False
                elif item["id"] not in seen:
                    queue.append((item["id"], in_media or item["id"] in media_roots, depth + 1))
                continue
            if media_kind(item.get("mimeType")) is None:
                continue
            found.append((item, in_media))
            if len(found) >= IMPORT_CAP:
                return found, False
    return found, complete


def _site_copy(item: dict) -> bool:
    """A file the site itself put in Drive (drive_mirror.py)."""
    props = item.get("appProperties") or {}
    return props.get("myzakat") == "1"


# ── The plan ─────────────────────────────────────────────────────────────

def build_plan(db: Session, client=None) -> Plan:
    """Read every project folder and decide what the site should change. Writes nothing."""
    client = client or drive_client.get_client()
    plan = Plan()
    projects = _projects(db)
    plan.projects = len(projects)
    labels = {p.ref: p.label for p in projects}

    media_home: dict[str, tuple[Ref, dict]] = {}   # file id → (project whose media folder holds it, item)
    present: set[str] = set()                       # file ids anywhere in a project folder
    for project in projects:
        roots: list[tuple[str, bool]] = []
        if project.folder_id:
            roots.append((project.folder_id, False))
        if project.media_folder_id:
            roots.append((project.media_folder_id, True))
        roots += [(fid, True) for fid in project.extra_media_folders]
        try:
            files, complete = _walk(client, roots)
        except Exception as exc:
            plan.complete = False
            plan.problems.append(f"{project.label}: the Drive folder could not be read.")
            logger.event(ev.DRIVE_SYNC_FAILED, "could not read a project's Drive folder",
                         level=logging.WARNING, exc=exc, outcome=ev.OUTCOME_FAILURE,
                         reason=ev.REASON_DRIVE_ERROR, project=f"{project.ref[0]}{project.ref[1]}")
            continue
        if not complete:
            plan.complete = False
            plan.problems.append(f"{project.label}: the folder is too large to read in full.")
        for item, in_media in files:
            present.add(item["id"])
            if in_media and item["id"] not in media_home:
                media_home[item["id"]] = (project.ref, item)
    plan.files_seen = len(present)

    assets = {a.drive_file_id: a for a in db.query(MediaAsset).filter(MediaAsset.drive_file_id.isnot(None)).all()}
    queued = {i.drive_file_id: i for i in db.query(MediaImport)
              .filter(MediaImport.status.in_(("pending", "processing", "done", "failed"))).all()}

    def entry(asset: MediaAsset, **extra) -> dict:
        return {"asset_id": asset.id, "filename": asset.filename, "media_type": asset.media_type,
                "status": asset.status, **extra}

    # New files, moves and returns: from the media folders.
    for file_id, (ref, item) in media_home.items():
        asset = assets.get(file_id)
        if asset is None:
            if _site_copy(item):
                continue
            pending = queued.get(file_id)
            if pending is not None:
                if pending.status in ("pending", "failed") and ref_of(pending) != ref:
                    plan.moves.append({"import_id": pending.id, "filename": pending.filename,
                                       "from": labels.get(ref_of(pending), "—"), "to": labels[ref],
                                       "to_ref": ref})
                continue
            if len(plan.imports) < IMPORTS_PER_PASS:
                plan.imports.append({"file_id": file_id, "filename": (item.get("name") or "file")[:255],
                                     "kind": media_kind(item.get("mimeType")), "size": int(item.get("size") or 0),
                                     "content_type": item.get("mimeType"), "to": labels[ref], "to_ref": ref})
            continue
        current = ref_of(asset)
        if asset.drive_hidden_at is not None:
            plan.restores.append(entry(asset, to=labels[ref], to_ref=ref,
                                       back_to=asset.drive_hidden_status or "submitted"))
        elif current != ref:
            plan.moves.append(entry(asset, **{"from": labels.get(current, "no project"), "to": labels[ref],
                                              "to_ref": ref}))

    # Gone: visible assets of a project whose file is in no project folder at all.
    if plan.complete:
        for file_id, asset in assets.items():
            if asset.status not in VISIBLE or asset.drive_hidden_at is not None:
                continue
            if file_id in present or ref_of(asset) is None:
                continue
            plan.hides.append(entry(asset, **{"from": labels.get(ref_of(asset), "—")}))
        public_total = sum(1 for a in assets.values() if a.status == "public") or 0
        limit = max(HIDE_LIMIT_MIN, int(public_total * HIDE_LIMIT_SHARE))
        if len(plan.hides) > limit:
            plan.hides_held_back = True
            plan.problems.append(
                f"{len(plan.hides)} photos and videos would disappear at once (limit {limit}). "
                "Nothing was hidden: check the Drive, then apply from the admin if this is intended.")
    return plan


# ── Applying it ──────────────────────────────────────────────────────────

def _set_ref(row, ref: Ref, *, proposal_attr: str) -> None:
    kind, rid = ref
    setattr(row, proposal_attr, rid if kind == "p" else None)
    row.fundraising_project_id = rid if kind == "f" else None


def apply_plan(db: Session, plan: Plan, *, force_hides: bool = False, trigger: str = "worker") -> dict:
    """Write what `build_plan` decided. `force_hides`: an admin confirmed hides the safety limit held back."""
    now = datetime.utcnow()
    counts = {"imported": 0, "moved": 0, "hidden": 0, "restored": 0}
    for item in plan.imports:
        if db.query(MediaImport.id).filter(MediaImport.drive_file_id == item["file_id"]).first():
            continue
        row = MediaImport(source=IMPORT_SOURCE, drive_file_id=item["file_id"], filename=item["filename"],
                          size_bytes=item["size"], content_type=item["content_type"], kind=item["kind"],
                          status="pending", publish=False)
        _set_ref(row, item["to_ref"], proposal_attr="proposal_id")
        db.add(row)
        counts["imported"] += 1
    for move in plan.moves:
        if "import_id" in move:
            row = db.query(MediaImport).filter(MediaImport.id == move["import_id"]).first()
            if row:
                _set_ref(row, move["to_ref"], proposal_attr="proposal_id")
                counts["moved"] += 1
            continue
        asset = db.query(MediaAsset).filter(MediaAsset.id == move["asset_id"]).first()
        if asset:
            _set_ref(asset, move["to_ref"], proposal_attr="project_id")
            counts["moved"] += 1
    for restore in plan.restores:
        asset = db.query(MediaAsset).filter(MediaAsset.id == restore["asset_id"]).first()
        if asset and asset.drive_hidden_at is not None:
            _set_ref(asset, restore["to_ref"], proposal_attr="project_id")
            asset.status = asset.drive_hidden_status if asset.drive_hidden_status in VISIBLE else "submitted"
            asset.drive_hidden_at = None
            asset.drive_hidden_status = None
            counts["restored"] += 1
    if plan.complete and (force_hides or not plan.hides_held_back):
        for hide in plan.hides:
            asset = db.query(MediaAsset).filter(MediaAsset.id == hide["asset_id"]).first()
            if asset and asset.status in VISIBLE and asset.drive_hidden_at is None:
                asset.drive_hidden_status = asset.status
                asset.status = "private"
                asset.drive_hidden_at = now
                counts["hidden"] += 1
    db.commit()
    if plan.hides_held_back and not force_hides:
        logger.event(ev.DRIVE_SYNC_FAILED, "the Drive media sync held back a large number of hides",
                     level=logging.ERROR, outcome=ev.OUTCOME_FAILURE, reason=ev.REASON_UNEXPECTED,
                     would_hide=len(plan.hides))
    if any(counts.values()):
        logger.event(ev.DRIVE_MEDIA_SYNCED, "the site's project media were brought in line with Drive",
                     outcome=ev.OUTCOME_SUCCESS, trigger=trigger, **counts)
    return counts


def run_pass(db: Session) -> dict:
    """One worker pass: plan, then apply (hides held back past the safety limit)."""
    if not is_enabled():
        return {}
    try:
        plan = build_plan(db)
    except Exception as exc:
        db.rollback()
        logger.event(ev.DRIVE_SYNC_FAILED, "could not compare the Drive with the site's media",
                     level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE, reason=ev.REASON_DRIVE_ERROR)
        return {}
    return apply_plan(db, plan, trigger="worker")
