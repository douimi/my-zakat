"""Short codes that tell staff which kind of project they are looking at.

  P-0007  a partner project: project proposal 7. A partner association asked
          MyZakat for funding, signed an agreement, delivers and reports.
  A-0003  a donation appeal: fundraising project 3. A public page where donors
          give toward a goal.

The two kinds have separate id sequences, so "project 7" and "fundraising 7"
can both exist; the letter is what keeps them apart, in the admin and in the
Shared Drive's folder names (drive_folders.py).

Display only: derived from the row id, never stored, never parsed back.
"""
from __future__ import annotations

from typing import Optional

PARTNER_PROJECT_PREFIX = "P"
DONATION_APPEAL_PREFIX = "A"


def _code(prefix: str, row_id: Optional[int]) -> Optional[str]:
    if row_id is None:
        return None
    return "%s-%04d" % (prefix, int(row_id))


def partner_project_code(proposal_id: Optional[int]) -> Optional[str]:
    """"P-0007" for project proposal 7; None without an id."""
    return _code(PARTNER_PROJECT_PREFIX, proposal_id)


def donation_appeal_code(fundraising_project_id: Optional[int]) -> Optional[str]:
    """"A-0003" for fundraising project 3; None without an id."""
    return _code(DONATION_APPEAL_PREFIX, fundraising_project_id)
