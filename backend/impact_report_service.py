"""Impact reports: what a project achieved, written by staff for donors.

One report per project, on either kind of project:

  partner project   a ProjectProposal     ImpactReport.project_id
  donation appeal   a FundraisingProject  ImpactReport.fundraising_project_id

(Both kinds share one project number, P7: project_codes.py.)

Staff write it in the admin (routers/impact_reports.py) as a draft, then
publish it. Only a published report is public: the public serializers below
are the only way one leaves the admin, and they take published rows only.

The text is plain text, blank lines between paragraphs. Nothing here turns it
into HTML, and the site renders it as text, so markup typed into the admin
shows as the characters typed and can never run.
"""
from __future__ import annotations

import re
from datetime import date, datetime
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from models import ImpactReport

DRAFT = "draft"
PUBLISHED = "published"

# What `people_reached` counts. The site has the plural forms of each, in
# English and Arabic (CompletedProjectCard.useBeneficiaries).
PEOPLE_UNITS = ("families", "people", "children", "orphans", "students", "women", "patients")

# The fields staff edit, and the only keys save() reads from its input.
TEXT_FIELDS = ("title", "title_ar", "summary", "summary_ar", "body", "body_ar", "location")
EDITABLE = TEXT_FIELDS + ("people_reached", "people_unit", "amount_spent_cents", "delivered_on")


class ImpactReportError(ValueError):
    """A report that cannot be saved or published as it stands."""


# ── Text ─────────────────────────────────────────────────────────────

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(value: Optional[str], *, multiline: bool) -> Optional[str]:
    """Trimmed plain text, or None when nothing is left.

    Line endings become \\n, control characters go, trailing spaces go, and runs
    of blank lines collapse to one, so "a paragraph" always means "text between
    two newlines". A single-line field loses its newlines altogether.
    """
    if value is None:
        return None
    text = _CONTROL.sub("", str(value).replace("\r\n", "\n").replace("\r", "\n"))
    if multiline:
        text = "\n".join(line.rstrip() for line in text.split("\n"))
        text = re.sub(r"\n{3,}", "\n\n", text)
    else:
        text = " ".join(text.split())
    text = text.strip()
    return text or None


def paragraphs(text: Optional[str]) -> list[str]:
    return [p.strip() for p in re.split(r"\n\s*\n", text or "") if p.strip()]


# ── Reading ──────────────────────────────────────────────────────────

def for_partner_project(db: Session, proposal_id: int) -> Optional[ImpactReport]:
    return db.query(ImpactReport).filter(ImpactReport.project_id == proposal_id).first()


def for_donation_appeal(db: Session, fundraising_project_id: int) -> Optional[ImpactReport]:
    return (db.query(ImpactReport)
            .filter(ImpactReport.fundraising_project_id == fundraising_project_id).first())


def status_map(db: Session, column, ids: Iterable[int]) -> dict[int, str]:
    """{project id: 'draft' | 'published'} for the admin list rows. One query."""
    ids = [i for i in ids if i is not None]
    if not ids:
        return {}
    rows = db.query(column, ImpactReport.status).filter(column.in_(ids)).all()
    return {pid: status for pid, status in rows}


def published_map(db: Session, column) -> dict[int, ImpactReport]:
    """{project id: its published report} for one kind of project. One query."""
    rows = (db.query(ImpactReport)
            .filter(column.isnot(None), ImpactReport.status == PUBLISHED).all())
    return {getattr(r, column.key): r for r in rows}


# ── Writing ──────────────────────────────────────────────────────────

def save(db: Session, report: Optional[ImpactReport], *, fields: dict, user_id: Optional[int],
         project_id: Optional[int] = None, fundraising_project_id: Optional[int] = None) -> ImpactReport:
    """Create the report or update it from `fields`, a partial update.

    A key absent from `fields` is left as it is; a key present with None or ''
    clears it. A published report stays published: saving it updates what the
    site shows, which is what "fix a typo" should do. The title cannot be
    cleared: it is what the panel and the site name the report by.
    """
    if (project_id is None) == (fundraising_project_id is None) and report is None:
        raise ImpactReportError("An impact report belongs to exactly one project.")
    creating = report is None
    if creating:
        report = ImpactReport(project_id=project_id, fundraising_project_id=fundraising_project_id,
                              status=DRAFT, created_by=user_id)

    for key in EDITABLE:
        if key not in fields:
            continue
        value = fields[key]
        if key in TEXT_FIELDS:
            value = clean_text(value, multiline=key in ("body", "body_ar"))
        elif key == "people_unit":
            value = (value or "").strip().lower() or None
            if value is not None and value not in PEOPLE_UNITS:
                raise ImpactReportError("Choose who was reached: %s." % ", ".join(PEOPLE_UNITS))
        elif key in ("people_reached", "amount_spent_cents"):
            if value is not None and int(value) < 0:
                raise ImpactReportError("Figures cannot be negative.")
            value = int(value) if value is not None else None
        setattr(report, key, value)

    if not report.title:
        raise ImpactReportError("Give the report a title.")
    if report.status == PUBLISHED:
        _check_publishable(report)

    report.updated_by = user_id
    report.updated_at = datetime.utcnow()
    if creating:
        db.add(report)
    db.commit()
    db.refresh(report)
    return report


def _check_publishable(report: ImpactReport) -> None:
    missing = [label for label, value in (("a title", report.title), ("a summary", report.summary))
               if not value]
    if missing:
        raise ImpactReportError("To publish, the report needs %s." % " and ".join(missing))


def publish(db: Session, report: ImpactReport, *, user_id: Optional[int]) -> ImpactReport:
    """Show the report on the site. The publication date is the first one:
    unpublishing to fix something and publishing again keeps it."""
    _check_publishable(report)
    report.status = PUBLISHED
    if report.published_at is None:
        report.published_at = datetime.utcnow()
    report.updated_by = user_id
    report.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(report)
    return report


def unpublish(db: Session, report: ImpactReport, *, user_id: Optional[int]) -> ImpactReport:
    report.status = DRAFT
    report.updated_by = user_id
    report.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(report)
    return report


# ── Serializers ──────────────────────────────────────────────────────

def _iso(value) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def _figures(report: ImpactReport) -> dict:
    return {
        "people_reached": report.people_reached,
        "people_unit": report.people_unit,
        "amount_spent_cents": report.amount_spent_cents,
        "amount_spent_usd": (report.amount_spent_cents / 100.0
                             if report.amount_spent_cents is not None else None),
        "delivered_on": _iso(report.delivered_on),
        "location": report.location,
    }


def serialize_admin(report: ImpactReport) -> dict:
    out = {
        "id": report.id,
        "project_id": report.project_id,
        "fundraising_project_id": report.fundraising_project_id,
        "status": report.status,
        "published_at": _iso(report.published_at),
        "created_by": report.created_by,
        "updated_by": report.updated_by,
        "created_at": _iso(report.created_at),
        "updated_at": _iso(report.updated_at),
    }
    for key in ("title", "title_ar", "summary", "summary_ar", "body", "body_ar"):
        out[key] = getattr(report, key)
    out.update(_figures(report))
    return out


def serialize_public_short(report: Optional[ImpactReport]) -> Optional[dict]:
    """What a project card needs: that there is a report, and its headline."""
    if report is None or report.status != PUBLISHED:
        return None
    return {
        "title": report.title,
        "title_ar": report.title_ar,
        "summary": report.summary,
        "summary_ar": report.summary_ar,
        "published_at": _iso(report.published_at),
    }


def serialize_public(report: Optional[ImpactReport]) -> Optional[dict]:
    """The whole published report, both languages: the site picks per locale.
    Never the authors, never a draft."""
    short = serialize_public_short(report)
    if short is None:
        return None
    short.update({"body": report.body, "body_ar": report.body_ar})
    short.update(_figures(report))
    short.pop("amount_spent_usd", None)
    return short
