"""The project number: one shared sequence, P1, P2, P3…, for both kinds of project.

  Partner project   a project proposal (a partner association asked MyZakat to
                    fund its work, signed an agreement, delivers and reports)
  Donation appeal   a fundraising project (a public page where donors give
                    toward a goal)

The owner's decision (2026-12-23): every project, of either kind, has one
number, the same in the admin and at the start of its Google Drive folder's
name ("1. Projects/P7 — …"). Before, the code was derived from each table's
own id (P-0007 for proposal 7, A-0003 for fundraising project 3); the two id
sequences overlap, which is why a letter had to keep them apart.

The number is stored (`project_no` on both tables, migration 54) and given
once, never reused, never changed:

  a donation appeal   when it is created (admin create, or a completed appeal
                      created from a Drive folder, drive_filing.py)
  a partner project   when it is approved (proposal_service.record_decision);
                      an application not yet approved has no number and no
                      code. A project reopened after approval keeps its number:
                      its Drive folder already carries it.
  catch-up            number_missing(), from the worker's Drive pass and the
                      Drive filing page, for anything that slipped through

One number cannot be given twice across the two tables, which a UNIQUE per
table cannot enforce: on Postgres every number comes from the sequence
`project_no_seq`; on SQLite (tests) the allocator emulates it with the highest
number in use, plus one.
"""
from __future__ import annotations

import re
from typing import Optional, Union

from sqlalchemy import func, or_, text
from sqlalchemy.orm import Session

from models import FundraisingProject, ProjectProposal

PREFIX = "P"
SEQUENCE = "project_no_seq"

# A partner project's statuses from approval onwards: it is a project (with a
# number and a Drive folder) from then on. drive_folders.FOLDER_STATUSES is
# this set.
NUMBERED_PROPOSAL_STATUSES = frozenset({
    "approved", "funded", "report_submitted", "report_changes_requested", "completed",
})

Record = Union[ProjectProposal, FundraisingProject]


def code_for(project_no: Optional[int]) -> Optional[str]:
    """"P7" for project number 7; None without a number."""
    if project_no is None:
        return None
    return "%s%d" % (PREFIX, int(project_no))


def project_code(record: Optional[Record]) -> Optional[str]:
    """The record's code, "P7", or None when it has no project number yet."""
    if record is None:
        return None
    return code_for(record.project_no)


_CODE = re.compile(r"^\s*#?\s*P?\s*-?\s*0*(\d{1,9})\s*$", re.IGNORECASE)


def parse_code(code: Optional[str]) -> Optional[int]:
    """The project number in "P7", "p7", "P 7", "P-0007" or "7"; None otherwise."""
    match = _CODE.match(code or "")
    if not match or int(match.group(1)) <= 0:
        return None
    return int(match.group(1))


def find_by_number(db: Session, project_no: int) -> Optional[Record]:
    """The partner project or donation appeal with this number, or None."""
    found = db.query(ProjectProposal).filter(ProjectProposal.project_no == project_no).first()
    if found is not None:
        return found
    return (db.query(FundraisingProject)
            .filter(FundraisingProject.project_no == project_no).first())


# ── Giving numbers ────────────────────────────────────────────────────

def _uses_sequence(db: Session) -> bool:
    return db.get_bind().dialect.name == "postgresql"


def next_project_no(db: Session) -> int:
    """A number no project has: the sequence's next value on Postgres."""
    if _uses_sequence(db):
        return int(db.execute(text("SELECT nextval('%s')" % SEQUENCE)).scalar())
    # SQLite (tests): the highest number in either table, plus one. The query
    # autoflushes, so a number given earlier in this session counts.
    highest = max(
        db.query(func.max(ProjectProposal.project_no)).scalar() or 0,
        db.query(func.max(FundraisingProject.project_no)).scalar() or 0,
    )
    return highest + 1


def ensure_project_no(db: Session, record: Record) -> int:
    """Give the record its project number if it has none; returns the number.

    Idempotent: a record that has one keeps it. Does not commit: the caller
    commits with the change that made the record a project (its creation, its
    approval), so a failed request leaves no number behind on the row (on
    Postgres the sequence value is spent, a harmless gap).
    """
    if record.project_no is None:
        record.project_no = next_project_no(db)
        db.flush()
    return record.project_no


def number_missing(db: Session) -> int:
    """Catch-up: number every project that should have a number and has none.

    Every donation appeal; every partner project from approval on, or with a
    Drive folder. In order of creation (an appeal's created_at, a partner
    project's submitted_at), the order migration 54 used. Commits; returns
    how many numbers were given.
    """
    appeals = (db.query(FundraisingProject)
               .filter(FundraisingProject.project_no.is_(None)).all())
    proposals = (db.query(ProjectProposal)
                 .filter(ProjectProposal.project_no.is_(None))
                 .filter(or_(ProjectProposal.status.in_(NUMBERED_PROPOSAL_STATUSES),
                             ProjectProposal.drive_folder_id.isnot(None)))
                 .all())
    if not appeals and not proposals:
        return 0
    dated = ([(a.created_at, 0, a.id, a) for a in appeals]
             + [(p.submitted_at, 1, p.id, p) for p in proposals])
    dated.sort(key=lambda row: (row[0] is None, row[0] or 0, row[1], row[2]))
    for _when, _kind, _id, record in dated:
        ensure_project_no(db, record)
    db.commit()
    return len(dated)
