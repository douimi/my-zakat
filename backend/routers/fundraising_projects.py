"""Fundraising projects — public read + admin CRUD.

Public (no auth):
  GET  /api/fundraising-projects                     → list active projects (homepage)
  GET  /api/fundraising-projects/by-slug/{slug}       → single project by slug
  GET  /api/fundraising-projects/by-slug/{slug}/media → its published field media,
                                                        once the project is completed

Admin (requires admin):
  GET  /api/fundraising-projects/admin/list   → all projects incl. inactive
  POST/PUT/DELETE + /adjust-spent quick-action
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from auth_utils import get_current_admin
from database import get_db
from logging_config import get_logger
from models import Donation, FundraisingProject, MediaAsset, ProjectProposal, User

logger = get_logger(__name__)
router = APIRouter()


# ── Helpers ──────────────────────────────────────────────────────────

# Donation rows the webhook writes for money that never arrived. They are kept
# for the funnel, but they are not money raised.
_NOT_MONEY = ("Abandoned", "Failed", "Pending")


def donated_map(db: Session, project_ids: list[int]) -> dict[int, tuple[int, int]]:
    """{project_id: (cents, count)} of the donations given to each project."""
    if not project_ids:
        return {}
    q = (
        db.query(Donation.fundraising_project_id, func.coalesce(func.sum(Donation.amount), 0.0), func.count(Donation.id))
        .filter(Donation.fundraising_project_id.in_(project_ids))
    )
    for word in _NOT_MONEY:
        q = q.filter(~Donation.frequency.ilike(word + "%"))
    return {pid: (int(round(total * 100)), n) for pid, total, n in q.group_by(Donation.fundraising_project_id).all()}


def _serialize(p: FundraisingProject, donated: tuple[int, int] = (0, 0)) -> dict:
    """`spent_amount` is everything raised: donations given to the project on the
    site plus `spent_cents`, what was raised outside them. Both parts are shown
    separately to staff."""
    donated_cents, donations_count = donated
    raised_cents = (p.spent_cents or 0) + donated_cents
    remaining_cents = max(0, (p.goal_cents or 0) - raised_cents)
    goal = (p.goal_cents or 0) / 100.0
    spent = raised_cents / 100.0
    remaining = remaining_cents / 100.0
    progress = 0.0
    if p.goal_cents and p.goal_cents > 0:
        progress = min(100.0, round(raised_cents / p.goal_cents * 100, 1))
    return {
        "id": p.id,
        "title": p.title,
        "slug": p.slug,
        "short_description": p.short_description,
        "description": p.description,
        "image_url": p.image_url,
        "goal_amount": goal,
        "spent_amount": spent,
        "raised_online_amount": donated_cents / 100.0,
        "raised_offline_amount": (p.spent_cents or 0) / 100.0,
        "donations_count": donations_count,
        "remaining_amount": remaining,
        "progress_percent": progress,
        "currency": p.currency or "USD",
        "suggested_donation": ((p.suggested_donation_cents or 0) / 100.0) if p.suggested_donation_cents else None,
        "deadline": p.deadline,
        "starts_at": p.starts_at,
        "status": p.status,
        "display_order": p.display_order,
        "is_active": p.is_active,
        "is_featured": p.is_featured,
        "category": p.category,
        "created_at": p.created_at,
        "updated_at": p.updated_at,
    }


def linked_proposal_ids(db: Session, project_id: int) -> list[int]:
    """The field dossiers that carry out this project."""
    return [pid for (pid,) in db.query(ProjectProposal.id)
            .filter(ProjectProposal.fundraising_project_id == project_id)
            .order_by(ProjectProposal.id).all()]


def _admin(db: Session, p: FundraisingProject) -> dict:
    """The public fields plus what only staff see: the linked dossiers."""
    out = _serialize(p, donated_map(db, [p.id]).get(p.id, (0, 0)))
    out["proposal_ids"] = linked_proposal_ids(db, p.id)
    return out


def _set_linked_proposals(db: Session, p: FundraisingProject, ids: list[int]) -> None:
    """Make exactly these dossiers the ones carrying out `p`."""
    import drive_folders
    wanted = set(ids)
    if wanted:
        found = {row.id: row for row in db.query(ProjectProposal)
                 .filter(ProjectProposal.id.in_(wanted)).all()}
        missing = wanted - set(found)
        if missing:
            raise HTTPException(status_code=400, detail="Unknown dossier(s): %s" % sorted(missing))
        not_approved = [i for i, row in found.items() if row.status not in drive_folders.FOLDER_STATUSES]
        if not_approved:
            raise HTTPException(status_code=400,
                                detail="Only approved dossiers can carry out a project: %s" % sorted(not_approved))
        for row in found.values():
            row.fundraising_project_id = p.id
    for row in db.query(ProjectProposal).filter(ProjectProposal.fundraising_project_id == p.id).all():
        if row.id not in wanted:
            row.fundraising_project_id = None


def public_media(db: Session, p: FundraisingProject) -> list[dict]:
    """Published photos and videos from the dossiers that carried the project out.

    Only what a reviewer published, and only what the public may see: no
    owner, no original, no file name.
    """
    ids = linked_proposal_ids(db, p.id)
    if not ids:
        return []
    assets = (db.query(MediaAsset)
              .filter(MediaAsset.project_id.in_(ids), MediaAsset.status == "public")
              .order_by(MediaAsset.created_at.asc(), MediaAsset.id.asc()).all())
    return [{
        "id": a.id,
        "media_type": a.media_type,
        "url": "/api/media-library/%d/file" % a.id,
        "thumbnail_url": ("/api/media-library/%d/thumb" % a.id
                          if a.thumbnail_key or a.media_type == "image" else None),
        "title": a.title,
        "description": a.description,
        "width": a.width,
        "height": a.height,
    } for a in assets]


def _to_cents(value: float | None) -> int | None:
    if value is None:
        return None
    return int(round(float(value) * 100))


# ── Schemas ──────────────────────────────────────────────────────────

class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=1, max_length=200, pattern=r"^[a-z0-9-]+$")
    short_description: str = Field(min_length=1)
    description: Optional[str] = None
    image_url: Optional[str] = None
    goal_amount: float = Field(gt=0)
    spent_amount: float = Field(default=0, ge=0)
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    suggested_donation: Optional[float] = Field(default=None, gt=0)
    deadline: Optional[datetime] = None
    starts_at: Optional[datetime] = None
    status: str = Field(default="active", pattern=r"^(active|upcoming|completed|paused)$")
    display_order: int = Field(default=0)
    is_active: bool = True
    is_featured: bool = False
    category: Optional[str] = Field(default=None, max_length=100)
    # The field dossiers carrying the project out (their media fill its page).
    proposal_ids: Optional[list[int]] = None


class ProjectUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = Field(default=None, pattern=r"^[a-z0-9-]+$")
    short_description: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    goal_amount: Optional[float] = Field(default=None, gt=0)
    spent_amount: Optional[float] = Field(default=None, ge=0)
    currency: Optional[str] = Field(default=None, pattern=r"^[A-Z]{3}$")
    suggested_donation: Optional[float] = Field(default=None, ge=0)
    deadline: Optional[datetime] = None
    starts_at: Optional[datetime] = None
    status: Optional[str] = Field(default=None, pattern=r"^(active|upcoming|completed|paused)$")
    display_order: Optional[int] = None
    is_active: Optional[bool] = None
    is_featured: Optional[bool] = None
    category: Optional[str] = None
    proposal_ids: Optional[list[int]] = None


class SpentAdjust(BaseModel):
    """Quick action: increment or overwrite spent amount without touching the rest."""
    spent_amount: Optional[float] = Field(default=None, ge=0)
    delta_amount: Optional[float] = None


# ── Public endpoints ────────────────────────────────────────────────

@router.get("/")
async def list_public(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
):
    """Homepage feed — active projects by default.

    When `include_inactive=true` the public /projects catalog also receives
    archived / hidden projects so donors can see the foundation's full track
    record. Active projects are always returned first (featured, then by
    display order), followed by inactive ones ordered by newest updates.
    """
    q = db.query(FundraisingProject)
    if not include_inactive:
        q = q.filter(FundraisingProject.is_active == True)  # noqa: E712
    rows = q.order_by(
        FundraisingProject.is_active.desc(),
        FundraisingProject.is_featured.desc(),
        FundraisingProject.display_order.asc(),
        FundraisingProject.id.asc(),
    ).all()
    donated = donated_map(db, [p.id for p in rows])
    return [_serialize(p, donated.get(p.id, (0, 0))) for p in rows]


def open_project(db: Session, project_id: Optional[int]) -> Optional[FundraisingProject]:
    """The project a donation may be given to, or None for 'where most needed'.

    Refuses a project that is hidden, upcoming or completed: the Donate page
    only offers open ones, but a page left open for a day can still post one.
    """
    if project_id is None:
        return None
    p = db.query(FundraisingProject).filter(FundraisingProject.id == project_id).first()
    if not p or not p.is_active or p.status in ("upcoming", "completed"):
        raise HTTPException(status_code=409, detail="This project is no longer taking donations. "
                                                    "Please choose another one, or give where the need is greatest.")
    return p


@router.get("/by-slug/{slug}")
async def get_by_slug(slug: str, db: Session = Depends(get_db)):
    """One project. Past (inactive) projects included: /projects lists them as
    the foundation's track record, so their pages must open too."""
    p = db.query(FundraisingProject).filter(FundraisingProject.slug == slug).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    out = _serialize(p, donated_map(db, [p.id]).get(p.id, (0, 0)))
    out["has_field_media"] = p.status == "completed" and bool(public_media(db, p))
    return out


@router.get("/by-slug/{slug}/media")
async def get_media_by_slug(slug: str, db: Session = Depends(get_db)):
    """What was done with the money, in pictures: the field teams' published
    photos and videos. Shown once the project is completed, never before."""
    p = db.query(FundraisingProject).filter(FundraisingProject.slug == slug).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    if p.status != "completed":
        return {"completed": False, "items": []}
    return {"completed": True, "items": public_media(db, p)}


# ── Admin endpoints ─────────────────────────────────────────────────

@router.get("/admin/proposal-options")
async def proposal_options(
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    """Approved-or-later field dossiers, to link to a project."""
    import drive_folders
    import proposal_service
    rows = (db.query(ProjectProposal)
            .filter(ProjectProposal.status.in_(drive_folders.FOLDER_STATUSES))
            .order_by(ProjectProposal.id.desc()).all())
    out = []
    for row in rows:
        version = proposal_service.current_version(db, row)
        out.append({
            "id": row.id,
            "project_name": version.project_name if version else None,
            "full_name": row.full_name,
            "status": row.status,
            "fundraising_project_id": row.fundraising_project_id,
        })
    return out


@router.get("/admin/list")
async def list_admin(
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    rows = (
        db.query(FundraisingProject)
        .order_by(FundraisingProject.display_order.asc(), FundraisingProject.id.desc())
        .all()
    )
    donated = donated_map(db, [p.id for p in rows])
    links: dict[int, list[int]] = {}
    for pid, fid in (db.query(ProjectProposal.id, ProjectProposal.fundraising_project_id)
                     .filter(ProjectProposal.fundraising_project_id.isnot(None)).all()):
        links.setdefault(fid, []).append(pid)
    return [{**_serialize(p, donated.get(p.id, (0, 0))), "proposal_ids": sorted(links.get(p.id, []))}
            for p in rows]


@router.get("/{project_id}")
async def get_admin(
    project_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    p = db.query(FundraisingProject).filter(FundraisingProject.id == project_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    return _admin(db, p)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    if db.query(FundraisingProject).filter(FundraisingProject.slug == payload.slug).first():
        raise HTTPException(status_code=400, detail="A project with this slug already exists")
    p = FundraisingProject(
        title=payload.title,
        slug=payload.slug,
        short_description=payload.short_description,
        description=payload.description,
        image_url=payload.image_url,
        goal_cents=_to_cents(payload.goal_amount),
        spent_cents=_to_cents(payload.spent_amount) or 0,
        currency=payload.currency,
        suggested_donation_cents=_to_cents(payload.suggested_donation),
        deadline=payload.deadline,
        starts_at=payload.starts_at,
        status=payload.status,
        display_order=payload.display_order,
        is_active=payload.is_active,
        is_featured=payload.is_featured,
        category=payload.category,
        created_by=current_admin.id,
    )
    db.add(p)
    db.flush()
    if payload.proposal_ids is not None:
        _set_linked_proposals(db, p, payload.proposal_ids)
    db.commit()
    db.refresh(p)
    logger.info("Admin %s created project %s (%s)", current_admin.email, p.id, p.slug)
    return _admin(db, p)


@router.put("/{project_id}")
async def update_project(
    project_id: int,
    payload: ProjectUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    p = db.query(FundraisingProject).filter(FundraisingProject.id == project_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    data = payload.model_dump(exclude_unset=True)
    proposal_ids = data.pop("proposal_ids", None)
    if proposal_ids is not None:
        _set_linked_proposals(db, p, proposal_ids)

    if "slug" in data and data["slug"] != p.slug:
        clash = db.query(FundraisingProject).filter(
            FundraisingProject.slug == data["slug"], FundraisingProject.id != project_id
        ).first()
        if clash:
            raise HTTPException(status_code=400, detail="Slug already in use")

    # Map dollars → cents for money fields.
    for money_field, cents_field in (
        ("goal_amount", "goal_cents"),
        ("spent_amount", "spent_cents"),
        ("suggested_donation", "suggested_donation_cents"),
    ):
        if money_field in data:
            val = data.pop(money_field)
            setattr(p, cents_field, _to_cents(val))

    for field, value in data.items():
        setattr(p, field, value)
    p.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(p)
    return _admin(db, p)


@router.post("/{project_id}/adjust-spent")
async def adjust_spent(
    project_id: int,
    payload: SpentAdjust,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    """Quick action for the common workflow: bump spent by $N or set it exactly."""
    p = db.query(FundraisingProject).filter(FundraisingProject.id == project_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")

    if payload.spent_amount is not None:
        p.spent_cents = _to_cents(payload.spent_amount) or 0
    elif payload.delta_amount is not None:
        delta = _to_cents(payload.delta_amount) or 0
        p.spent_cents = max(0, (p.spent_cents or 0) + delta)
    else:
        raise HTTPException(status_code=400, detail="Provide spent_amount or delta_amount")

    p.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(p)
    return _serialize(p, donated_map(db, [p.id]).get(p.id, (0, 0)))


@router.delete("/{project_id}")
async def delete_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    p = db.query(FundraisingProject).filter(FundraisingProject.id == project_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(p)
    db.commit()
    return {"deleted": True}
