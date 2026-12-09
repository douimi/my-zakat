"""Completed field projects, shown publicly with their photos and videos.

  GET /api/field-projects          completed projects with published media, newest first
  GET /api/field-projects/{id}     one of them, with every published photo and video

A project here is a ProjectProposal whose completion report was accepted
(status 'completed'). It is public only once an admin has published at least
one photo or video filed under it: publishing media is the deliberate act that
puts a project on the site.

A dossier holds an applicant's personal data (name, national ID, phone,
address). None of it leaves this module. What is shown comes from the funding
agreement, which staff wrote and reviewed (title, location, beneficiaries,
amount), falling back to the project's own name and counts only where there is
no agreement. The applicant's free text is never shown.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

import proposal_service
from database import get_db
from models import MediaAsset, ProjectProposal, ProposalAgreement

router = APIRouter()


def _first_line(text: Optional[str], limit: int = 120) -> Optional[str]:
    if not text:
        return None
    line = " ".join(str(text).strip().splitlines()[0].split()) if str(text).strip() else ""
    return line[:limit] or None


def _media_counts(db: Session, ids: list[int]) -> dict[int, dict[str, int]]:
    out: dict[int, dict[str, int]] = {}
    if not ids:
        return out
    for pid, kind, n in (db.query(MediaAsset.project_id, MediaAsset.media_type, func.count(MediaAsset.id))
                         .filter(MediaAsset.project_id.in_(ids), MediaAsset.status == "public")
                         .group_by(MediaAsset.project_id, MediaAsset.media_type).all()):
        out.setdefault(pid, {"image": 0, "video": 0})[kind] = n
    return out


def _cover(db: Session, project_id: int) -> Optional[str]:
    """A thumbnail for the card: the first published photo, else a video's."""
    for kind in ("image", "video"):
        asset = (db.query(MediaAsset)
                 .filter(MediaAsset.project_id == project_id, MediaAsset.status == "public",
                         MediaAsset.media_type == kind)
                 .order_by(MediaAsset.created_at.asc(), MediaAsset.id.asc()).first())
        if asset is not None and (kind == "image" or asset.thumbnail_key):
            return "/api/media-library/%d/thumb" % asset.id
    return None


def _summary(db: Session, dossier: ProjectProposal, counts: dict[str, int]) -> dict:
    agreement = (db.query(ProposalAgreement)
                 .filter(ProposalAgreement.proposal_id == dossier.id).first())
    version = proposal_service.current_version(db, dossier)
    if agreement is not None:
        title, location = agreement.project_title, agreement.location
        count, label = agreement.target_count, agreement.target_label
        amount = agreement.approved_funding_usd
    else:
        title = version.project_name if version else None
        location = _first_line(version.implementation_location) if version else None
        count = version.number_of_beneficiaries if version else None
        label = version.unit_type if version else None
        amount = version.total_amount_usd if version else None
    return {
        "id": dossier.id,
        "title": _first_line(title, 200) or "Project %d" % dossier.id,
        "location": _first_line(location),
        "beneficiaries": count,
        "beneficiaries_label": label,
        "amount_usd": amount,
        "completed_at": dossier.reviewed_at,
        "photos": counts.get("image", 0),
        "videos": counts.get("video", 0),
        "cover_url": _cover(db, dossier.id),
    }


def _published_projects(db: Session):
    """Completed dossiers that have at least one published photo or video."""
    with_media = (db.query(MediaAsset.project_id)
                  .filter(MediaAsset.status == "public", MediaAsset.project_id.isnot(None))
                  .distinct())
    return (db.query(ProjectProposal)
            .filter(ProjectProposal.status == proposal_service.COMPLETED)
            .filter(ProjectProposal.id.in_(with_media)))


@router.get("")
async def list_completed(
    limit: int = Query(12, ge=1, le=200),
    db: Session = Depends(get_db),
):
    rows = (_published_projects(db)
            .order_by(ProjectProposal.reviewed_at.desc().nullslast(), ProjectProposal.id.desc())
            .limit(limit).all())
    counts = _media_counts(db, [r.id for r in rows])
    total = _published_projects(db).count()
    return {"total": total, "items": [_summary(db, r, counts.get(r.id, {})) for r in rows]}


@router.get("/{project_id}")
async def get_completed(project_id: int, db: Session = Depends(get_db)):
    dossier = _published_projects(db).filter(ProjectProposal.id == project_id).first()
    if dossier is None:
        raise HTTPException(status_code=404, detail="Project not found")
    assets = (db.query(MediaAsset)
              .filter(MediaAsset.project_id == dossier.id, MediaAsset.status == "public")
              .order_by(MediaAsset.created_at.asc(), MediaAsset.id.asc()).all())
    counts = {"image": sum(a.media_type == "image" for a in assets),
              "video": sum(a.media_type == "video" for a in assets)}
    out = _summary(db, dossier, counts)
    out["media"] = [{
        "id": a.id,
        "media_type": a.media_type,
        "url": "/api/media-library/%d/file" % a.id,
        "thumbnail_url": ("/api/media-library/%d/thumb" % a.id
                          if a.thumbnail_key or a.media_type == "image" else None),
        "title": a.title,
        "description": a.description,
    } for a in assets]
    return out
