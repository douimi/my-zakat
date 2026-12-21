"""Every project on the public site, in one list, with its photos and videos.

  GET /api/field-projects                     proposals and fundraising projects together
  GET /api/field-projects/{id}                one proposal, with every published photo and video
  GET /api/field-projects/fundraising/{slug}  one fundraising project, the same

Two kinds of project, shown side by side on the homepage:

  proposal     a ProjectProposal from approval onwards (approved, funded, report
               submitted or sent back, completed). Tagged Completed once its
               completion report was accepted, In progress before that.
  fundraising  a FundraisingProject still on the site (is_active), or an
               archived one that has published photos or videos. Tagged
               Completed when staff marked it so.

Either one may have photos and videos, completed or not: whatever an admin
published from the media library under it (media_assets.project_id, or
media_assets.fundraising_project_id). Only `status = 'public'` media is shown.

Either one may also have an impact report (impact_reports, written by staff in
the admin). Only a published one is shown: `has_impact_report` and its headline
(`impact_report`: title, summary, both languages) on every list item, the whole
report on the detail endpoints. A draft never appears here.

A dossier holds an applicant's personal data (name, national ID, phone,
address). None of it leaves this module. What is shown of a proposal comes from
the funding agreement, which staff wrote and reviewed (title, location,
beneficiaries, amount), falling back to the project's own name and counts only
where there is no agreement. The applicant's free text is never shown.
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

import impact_report_service
import proposal_service
from database import get_db
from models import FundraisingProject, ImpactReport, MediaAsset, ProjectProposal, ProposalAgreement
from routers.fundraising_projects import _serialize as serialize_fundraising, donated_map

router = APIRouter()

# From approval onwards: the proposals that are real projects. Before that an
# application is the applicant's, not the foundation's, and is never shown.
PUBLIC_PROPOSAL_STATUSES = frozenset({
    "approved", proposal_service.FUNDED, proposal_service.REPORT_SUBMITTED,
    proposal_service.REPORT_CHANGES_REQUESTED, proposal_service.COMPLETED,
})


def _first_line(text: Optional[str], limit: int = 120) -> Optional[str]:
    if not text:
        return None
    line = " ".join(str(text).strip().splitlines()[0].split()) if str(text).strip() else ""
    return line[:limit] or None


# ── Published media ──────────────────────────────────────────────────

def _media_stats(db: Session, column) -> dict[int, dict]:
    """{project id: {"image": n, "video": n, "latest": datetime}} of published media."""
    out: dict[int, dict] = {}
    rows = (db.query(column, MediaAsset.media_type, func.count(MediaAsset.id), func.max(MediaAsset.created_at))
            .filter(column.isnot(None), MediaAsset.status == "public")
            .group_by(column, MediaAsset.media_type).all())
    for pid, kind, n, latest in rows:
        entry = out.setdefault(pid, {"image": 0, "video": 0, "latest": None})
        entry[kind] = n
        if latest is not None and (entry["latest"] is None or latest > entry["latest"]):
            entry["latest"] = latest
    return out


def _published(db: Session, column, project_id: int) -> list[MediaAsset]:
    return (db.query(MediaAsset)
            .filter(column == project_id, MediaAsset.status == "public")
            .order_by(MediaAsset.created_at.asc(), MediaAsset.id.asc()).all())


def _cover(db: Session, column, project_id: int) -> Optional[str]:
    """A thumbnail for the card: the first published photo, else a video's."""
    for kind in ("image", "video"):
        asset = (db.query(MediaAsset)
                 .filter(column == project_id, MediaAsset.status == "public",
                         MediaAsset.media_type == kind)
                 .order_by(MediaAsset.created_at.asc(), MediaAsset.id.asc()).first())
        if asset is not None and (kind == "image" or asset.thumbnail_key):
            return "/api/media-library/%d/thumb" % asset.id
    return None


def _serialize_media(assets: list[MediaAsset]) -> list[dict]:
    return [{
        "id": a.id,
        "media_type": a.media_type,
        "url": "/api/media-library/%d/file" % a.id,
        "thumbnail_url": ("/api/media-library/%d/thumb" % a.id
                          if a.thumbnail_key or a.media_type == "image" else None),
        "title": a.title,
        "description": a.description,
    } for a in assets]


# ── The two kinds ────────────────────────────────────────────────────

def _with_report(item: dict, report: Optional[ImpactReport], *, full: bool = False) -> dict:
    """The published report on an item: its headline in a list, all of it on a page."""
    short = impact_report_service.serialize_public_short(report)
    item["has_impact_report"] = short is not None
    item["impact_report"] = impact_report_service.serialize_public(report) if full else short
    return item


def _proposal_item(db: Session, dossier: ProjectProposal, stats: dict) -> dict:
    agreement = (db.query(ProposalAgreement)
                 .filter(ProposalAgreement.proposal_id == dossier.id).first())
    if agreement is not None:
        title, location = agreement.project_title, agreement.location
        count, label = agreement.target_count, agreement.target_label
        amount = agreement.approved_funding_usd
    else:
        version = proposal_service.current_version(db, dossier)
        title = version.project_name if version else None
        location = _first_line(version.implementation_location) if version else None
        count = version.number_of_beneficiaries if version else None
        label = version.unit_type if version else None
        amount = version.total_amount_usd if version else None
    completed = dossier.status == proposal_service.COMPLETED
    photos, videos = stats.get("image", 0), stats.get("video", 0)
    return {
        "kind": "proposal",
        "key": "p%d" % dossier.id,
        "id": dossier.id,
        "title": _first_line(title, 200) or "Project %d" % dossier.id,
        "location": _first_line(location),
        "beneficiaries": count,
        "beneficiaries_label": label,
        "amount_usd": amount,
        "completed": completed,
        "completed_at": dossier.reviewed_at if completed else None,
        "photos": photos,
        "videos": videos,
        "cover_url": _cover(db, MediaAsset.project_id, dossier.id) if photos or videos else None,
        "page": "/completed-projects/%d" % dossier.id,
        "fundraising": None,
        "_latest": stats.get("latest"),
    }


def _fundraising_item(db: Session, project: FundraisingProject, stats: dict, donated) -> dict:
    photos, videos = stats.get("image", 0), stats.get("video", 0)
    return {
        "kind": "fundraising",
        "key": "f%d" % project.id,
        "id": project.id,
        "title": project.title,
        # Set for appeals made from a Drive folder of finished work (migration 52).
        "location": project.location,
        "beneficiaries": None,
        "beneficiaries_label": None,
        "amount_usd": None,
        "completed": project.status == "completed",
        "completed_at": project.completed_on if project.status == "completed" else None,
        "photos": photos,
        "videos": videos,
        "cover_url": (_cover(db, MediaAsset.fundraising_project_id, project.id)
                      if photos or videos else None),
        "page": "/projects/%s" % project.slug,
        # Everything the donation card needs: goal, raised, status, slug.
        "fundraising": serialize_fundraising(project, donated),
        "_latest": stats.get("latest"),
    }


def _is_open(project: FundraisingProject, item: dict) -> bool:
    data = item["fundraising"]
    return (project.is_active and project.status not in ("completed", "upcoming")
            and data["progress_percent"] < 100)


def _all_items(db: Session) -> list[dict]:
    proposal_stats = _media_stats(db, MediaAsset.project_id)
    fundraising_stats = _media_stats(db, MediaAsset.fundraising_project_id)
    proposal_reports = impact_report_service.published_map(db, ImpactReport.project_id)
    fundraising_reports = impact_report_service.published_map(db, ImpactReport.fundraising_project_id)

    dossiers = (db.query(ProjectProposal)
                .filter(ProjectProposal.status.in_(PUBLIC_PROPOSAL_STATUSES)).all())
    # An archived appeal stays listed for what it has to show: photos, videos
    # or a published impact report.
    with_media = list(fundraising_stats) + list(fundraising_reports)
    projects = (db.query(FundraisingProject)
                .filter(FundraisingProject.is_active.is_(True)
                        | FundraisingProject.id.in_(with_media or [0])).all())
    donated = donated_map(db, [p.id for p in projects])

    # The order on the homepage: projects with photos or videos first, newest
    # media first; then appeals open for donations (featured first); then
    # proposals under way, completed ones, other fundraising projects
    # (funded, upcoming), and archived ones last. Each group's key has one shape.
    def newest(when: Optional[datetime]) -> float:
        return -when.timestamp() if when else 0.0

    ranked = []
    for d in dossiers:
        item = _with_report(_proposal_item(db, d, proposal_stats.get(d.id, {})), proposal_reports.get(d.id))
        if item["photos"] or item["videos"]:
            key = (0, newest(item["_latest"]), -d.id)
        else:
            key = (3 if item["completed"] else 2, newest(d.reviewed_at), -d.id)
        ranked.append((key, item))
    for p in projects:
        item = _with_report(_fundraising_item(db, p, fundraising_stats.get(p.id, {}), donated.get(p.id, (0, 0))),
                            fundraising_reports.get(p.id))
        if item["photos"] or item["videos"]:
            key = (0, newest(item["_latest"]), -p.id)
        elif _is_open(p, item):
            key = (1, -int(bool(p.is_featured)), p.display_order or 0, p.id)
        else:
            key = (4 if p.is_active else 5, p.display_order or 0, -p.id)
        ranked.append((key, item))

    ranked.sort(key=lambda pair: pair[0])
    items = [item for _, item in ranked]
    for item in items:
        item.pop("_latest", None)
    return items


# ── Endpoints ────────────────────────────────────────────────────────

@router.get("")
async def list_projects(
    limit: int = Query(200, ge=1, le=500),
    db: Session = Depends(get_db),
):
    items = _all_items(db)
    return {"total": len(items), "items": items[:limit]}


@router.get("/fundraising/{slug}")
async def get_fundraising(slug: str, db: Session = Depends(get_db)):
    project = db.query(FundraisingProject).filter(FundraisingProject.slug == slug).first()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    assets = _published(db, MediaAsset.fundraising_project_id, project.id)
    report = impact_report_service.for_donation_appeal(db, project.id)
    if report is not None and report.status != impact_report_service.PUBLISHED:
        report = None
    # An archived project stays reachable only for what it has to show.
    if not project.is_active and not assets and report is None:
        raise HTTPException(status_code=404, detail="Project not found")
    stats = {"image": sum(a.media_type == "image" for a in assets),
             "video": sum(a.media_type == "video" for a in assets)}
    out = _fundraising_item(db, project, stats, donated_map(db, [project.id]).get(project.id, (0, 0)))
    _with_report(out, report, full=True)
    out.pop("_latest", None)
    out["media"] = _serialize_media(assets)
    return out


@router.get("/{project_id}")
async def get_proposal(project_id: int, db: Session = Depends(get_db)):
    dossier = (db.query(ProjectProposal)
               .filter(ProjectProposal.id == project_id,
                       ProjectProposal.status.in_(PUBLIC_PROPOSAL_STATUSES)).first())
    if dossier is None:
        raise HTTPException(status_code=404, detail="Project not found")
    assets = _published(db, MediaAsset.project_id, dossier.id)
    stats = {"image": sum(a.media_type == "image" for a in assets),
             "video": sum(a.media_type == "video" for a in assets)}
    out = _proposal_item(db, dossier, stats)
    _with_report(out, impact_report_service.for_partner_project(db, dossier.id), full=True)
    out.pop("_latest", None)
    out["media"] = _serialize_media(assets)
    return out
