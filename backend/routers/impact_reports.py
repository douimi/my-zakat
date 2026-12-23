"""Impact reports in the admin: write, publish, unpublish, delete.

Mounted beside each kind of project's own admin router, with that router's
roles, so whoever manages a project manages its report:

  Partner projects, admin or manager — prefix /api/project-proposals
  Donation appeals, admin only       — prefix /api/fundraising-projects

Both kinds share one project number (P7, project_codes.py); the paths take
each table's own id.

  GET    /{id}/impact-report            → {"exists", "report"} (report null when none)
  PUT    /{id}/impact-report            → create or update (partial); a new one is a draft
  POST   /{id}/impact-report/publish    → show it on the site
  POST   /{id}/impact-report/unpublish  → back to draft, off the site
  DELETE /{id}/impact-report            → remove it

The public side is in routers/field_projects.py, which shows published reports
only. Rules live in impact_report_service.py.
"""
from __future__ import annotations

from datetime import date
from typing import Callable, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import impact_report_service as service
from auth_utils import get_current_admin, get_current_manager_or_admin
from database import get_db
from logging_config import get_logger
from models import FundraisingProject, ProjectProposal, User
from project_codes import project_code

logger = get_logger(__name__)

partner_router = APIRouter()
appeal_router = APIRouter()


class ImpactReportUpdate(BaseModel):
    """Every field optional: a key left out is left as it is."""
    title: Optional[str] = Field(default=None, max_length=200)
    title_ar: Optional[str] = Field(default=None, max_length=200)
    summary: Optional[str] = Field(default=None, max_length=600)
    summary_ar: Optional[str] = Field(default=None, max_length=600)
    body: Optional[str] = Field(default=None, max_length=20000)
    body_ar: Optional[str] = Field(default=None, max_length=20000)
    people_reached: Optional[int] = Field(default=None, ge=0, le=100_000_000)
    people_unit: Optional[str] = Field(default=None, max_length=20)
    # Dollars, like the rest of the admin API; stored in cents.
    amount_spent: Optional[float] = Field(default=None, ge=0, le=1_000_000_000)
    delivered_on: Optional[date] = None
    location: Optional[str] = Field(default=None, max_length=200)


def _fields(payload: ImpactReportUpdate) -> dict:
    data = payload.model_dump(exclude_unset=True)
    if "amount_spent" in data:
        amount = data.pop("amount_spent")
        data["amount_spent_cents"] = int(round(amount * 100)) if amount is not None else None
    return data


def _response(report) -> dict:
    return {"exists": report is not None,
            "report": service.serialize_admin(report) if report is not None else None}


def _routes(router: APIRouter, *, guard: Callable, load: Callable, find: Callable,
            target: str) -> None:
    """The same five endpoints for one kind of project."""

    def code(db: Session, project_id: int) -> str:
        """"P7" for the logs; the row id when it has no project number."""
        return project_code(load(db, project_id)) or "%s #%d" % (target, project_id)

    def _require(db: Session, project_id: int):
        report = find(db, project_id)
        if report is None:
            raise HTTPException(status_code=404, detail="This project has no impact report yet.")
        return report

    @router.get("/{project_id}/impact-report")
    async def get_report(project_id: int, db: Session = Depends(get_db), user: User = Depends(guard)):
        load(db, project_id)
        return _response(find(db, project_id))

    @router.put("/{project_id}/impact-report")
    async def put_report(project_id: int, payload: ImpactReportUpdate,
                         db: Session = Depends(get_db), user: User = Depends(guard)):
        load(db, project_id)
        existing = find(db, project_id)
        try:
            report = service.save(db, existing, fields=_fields(payload), user_id=user.id,
                                  **{target: project_id})
        except service.ImpactReportError as exc:
            db.rollback()
            raise HTTPException(status_code=400, detail=str(exc))
        logger.info("Impact report for %s %s by %s", code(db, project_id),
                    "created" if existing is None else "saved", user.email)
        return _response(report)

    @router.post("/{project_id}/impact-report/publish")
    async def publish_report(project_id: int, db: Session = Depends(get_db), user: User = Depends(guard)):
        load(db, project_id)
        try:
            report = service.publish(db, _require(db, project_id), user_id=user.id)
        except service.ImpactReportError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        logger.info("Impact report for %s published by %s", code(db, project_id), user.email)
        return _response(report)

    @router.post("/{project_id}/impact-report/unpublish")
    async def unpublish_report(project_id: int, db: Session = Depends(get_db), user: User = Depends(guard)):
        load(db, project_id)
        report = service.unpublish(db, _require(db, project_id), user_id=user.id)
        logger.info("Impact report for %s unpublished by %s", code(db, project_id), user.email)
        return _response(report)

    @router.delete("/{project_id}/impact-report")
    async def delete_report(project_id: int, db: Session = Depends(get_db), user: User = Depends(guard)):
        load(db, project_id)
        db.delete(_require(db, project_id))
        db.commit()
        logger.info("Impact report for %s deleted by %s", code(db, project_id), user.email)
        return {"deleted": True}


def _load_partner_project(db: Session, proposal_id: int) -> ProjectProposal:
    found = db.query(ProjectProposal).filter(ProjectProposal.id == proposal_id).first()
    if found is None:
        raise HTTPException(status_code=404, detail="Proposal not found")
    return found


def _load_donation_appeal(db: Session, project_id: int) -> FundraisingProject:
    found = db.query(FundraisingProject).filter(FundraisingProject.id == project_id).first()
    if found is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return found


# Partner projects: the proposals router's roles (admin or manager).
_routes(partner_router, guard=get_current_manager_or_admin, load=_load_partner_project,
        find=service.for_partner_project, target="project_id")

# Donation appeals: the fundraising router's role (admin only).
_routes(appeal_router, guard=get_current_admin, load=_load_donation_appeal,
        find=service.for_donation_appeal, target="fundraising_project_id")
