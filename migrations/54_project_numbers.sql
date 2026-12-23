-- Migration 54: one project number, P1, P2, P3…, for partner projects and
-- donation appeals alike.
--
-- The owner's decision (2026-12-23). Until now the code came from each
-- table's own id: P-0007 for project proposal 7, A-0003 for fundraising
-- project 3, and the Drive folders were named the same way. From now on every
-- project of either kind has ONE number from ONE sequence, the same in the
-- admin and at the start of its Drive folder's name:
--
--   1. Projects/P7 — <drive_title, or the project name / appeal title>/
--                   1. Agreement  2. Reports  3. Photos & videos
--
-- Donation appeals now get the same three subfolders as partner projects (the
-- appeal's "Photos & videos" becomes "3. Photos & videos"; the worker renames
-- it and creates the other two, drive_folders.reorganise, layout version 4).
--
--   project_no_seq                 the sequence every new number comes from
--                                  (project_codes.next_project_no). A UNIQUE per
--                                  table cannot stop the same number being given
--                                  in both tables; one sequence does.
--   *.project_no                   the number; NULL for an application not yet
--                                  approved. Given once, never reused.
--   *.drive_title                  the Drive folder's title when it should
--                                  differ from the site's; NULL uses the site's.
--   fundraising_projects.drive_agreement_folder_id, drive_reports_folder_id
--                                  the appeal's two new subfolders, by id.
--
-- Data, from the owner-approved numbering (frontend/.preview/drive-reorg/
-- numbering.json): numbers 1–12 in date order of the work, each with a clear
-- Drive title. Appeals 3 and 6 are linked to the folders already made for them
-- in Drive, only if they have none. Every other appeal, and every partner
-- project from approval on (or with a Drive folder), is then numbered in order
-- of creation, after the highest number; the sequence continues from there.
-- Site titles are not changed.
--
-- Additive and idempotent (every data step skips rows already done). Pre-deploy
-- phase: the new code reads these columns. Applied by scripts/migrate.sh.

SET client_encoding = 'UTF8';

CREATE SEQUENCE IF NOT EXISTS project_no_seq;

ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS project_no INTEGER NULL UNIQUE;
ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS drive_title VARCHAR(200) NULL;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS project_no INTEGER NULL UNIQUE;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS drive_title VARCHAR(200) NULL;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS drive_agreement_folder_id VARCHAR(128) NULL;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS drive_reports_folder_id VARCHAR(128) NULL;

-- ── The owner's numbering ────────────────────────────────────────────
-- (kind, id, number, Drive title). A number already taken in either table is
-- never given again; a row that already has a number keeps it.

DROP TABLE IF EXISTS _project_numbering;
CREATE TEMP TABLE _project_numbering (
    kind        TEXT NOT NULL,          -- 'fundraising' | 'proposal'
    id          INTEGER NOT NULL,
    project_no  INTEGER NOT NULL,
    drive_title VARCHAR(200) NOT NULL
);

INSERT INTO _project_numbering (kind, id, project_no, drive_title) VALUES
    ('fundraising', 11,  1, 'Gaza — Eid meat distribution and tents (May 2026)'),
    ('fundraising',  9,  2, 'Gaza — Chicken distribution for 200 families (May 2026)'),
    ('fundraising',  3,  3, 'Gaza — Fresh vegetables for 100 families (June 2026)'),
    ('proposal',     6,  4, 'Gaza — Children''s clothing distribution (June 2026)'),
    ('fundraising',  6,  5, 'Gaza — Emergency aid for 10 displaced families (Aug 2026)'),
    ('proposal',     4,  6, 'Gaza, Al-Mawasi — Rice and potatoes distribution (Sep 2026)'),
    ('proposal',     8,  7, 'Gaza, Khan Younis — Food supplies for families (Oct 2026)'),
    ('proposal',     9,  8, 'Gaza, Khan Younis — Winter blankets distribution (Nov 2026)'),
    ('fundraising',  7,  9, 'Gaza — Winter blankets appeal (Wrap Gaza in Warmth)'),
    ('fundraising',  8, 10, 'Gaza — Food for 50 families appeal'),
    ('fundraising',  4, 11, 'Gaza — Clothing for 150 children appeal'),
    ('fundraising', 10, 12, 'Gaza — Emergency food relief (merged into P6)');

UPDATE fundraising_projects f
   SET project_no = n.project_no, drive_title = n.drive_title
  FROM _project_numbering n
 WHERE n.kind = 'fundraising' AND f.id = n.id AND f.project_no IS NULL
   AND NOT EXISTS (SELECT 1 FROM fundraising_projects x WHERE x.project_no = n.project_no)
   AND NOT EXISTS (SELECT 1 FROM project_proposals x WHERE x.project_no = n.project_no);

UPDATE project_proposals p
   SET project_no = n.project_no, drive_title = n.drive_title
  FROM _project_numbering n
 WHERE n.kind = 'proposal' AND p.id = n.id AND p.project_no IS NULL
   AND NOT EXISTS (SELECT 1 FROM fundraising_projects x WHERE x.project_no = n.project_no)
   AND NOT EXISTS (SELECT 1 FROM project_proposals x WHERE x.project_no = n.project_no);

DROP TABLE _project_numbering;

-- ── Folders already made in Drive for appeals 3 and 6 ────────────────
-- Linked only to an appeal that has no folder yet. drive_folder_applied NULL:
-- the worker puts the folder and its subfolders in the layout on its next pass.

UPDATE fundraising_projects
   SET drive_folder_id = '1N9bF_Bnxj64g_8fcIGo5AptIKUy3D0yg',
       drive_media_folder_id = '1NQKEhta3Jp_BdHWgWxGmpaEYx6N4Z-D4',
       drive_agreement_folder_id = '1rydcJhElfmZpzFkes2NiEOZpSB6AiCEO',
       drive_reports_folder_id = '1jv1EsExrDazRUii_znlgAJrg99E1KiaU',
       drive_folder_applied = NULL
 WHERE id = 3 AND drive_folder_id IS NULL;

UPDATE fundraising_projects
   SET drive_folder_id = '1K454wik5mA0lxd8lbLO0ygl3eg2PAFVx',
       drive_media_folder_id = '1YgVYfheH8sF91LecokIqH10wlBs8WjED',
       drive_agreement_folder_id = '1dmu7BA9FPkru7eW4YzxN3qQf5ei-Uqgk',
       drive_reports_folder_id = '1W2hyXvW_AWn28uwEZGhfZq187phdmf7R',
       drive_folder_applied = NULL
 WHERE id = 6 AND drive_folder_id IS NULL;

-- ── Everything else, in order of creation ────────────────────────────
-- Every donation appeal, and every partner project from approval on (or that
-- has a Drive folder), still without a number. Ties: appeals first, then by id
-- (project_codes.number_missing does the same).

WITH base AS (
    SELECT GREATEST(COALESCE((SELECT MAX(project_no) FROM project_proposals), 0),
                    COALESCE((SELECT MAX(project_no) FROM fundraising_projects), 0)) AS n
), todo AS (
    SELECT 'f' AS kind, id, created_at AS at
      FROM fundraising_projects
     WHERE project_no IS NULL
    UNION ALL
    SELECT 'p' AS kind, id, submitted_at AS at
      FROM project_proposals
     WHERE project_no IS NULL
       AND (status IN ('approved', 'funded', 'report_submitted',
                       'report_changes_requested', 'completed')
            OR drive_folder_id IS NOT NULL)
), numbered AS (
    SELECT kind, id,
           (SELECT n FROM base) + ROW_NUMBER() OVER (ORDER BY at NULLS LAST, kind, id) AS no
      FROM todo
), appeals AS (
    UPDATE fundraising_projects f
       SET project_no = numbered.no
      FROM numbered
     WHERE numbered.kind = 'f' AND f.id = numbered.id
    RETURNING f.id
)
UPDATE project_proposals p
   SET project_no = numbered.no
  FROM numbered
 WHERE numbered.kind = 'p' AND p.id = numbered.id;

-- ── The sequence continues after the highest number ──────────────────
-- setval(…, 1, false) on an empty database: the first nextval is then 1.

SELECT setval('project_no_seq',
              GREATEST(m.n, 1),
              m.n > 0)
  FROM (SELECT GREATEST(COALESCE((SELECT MAX(project_no) FROM project_proposals), 0),
                        COALESCE((SELECT MAX(project_no) FROM fundraising_projects), 0)) AS n) m;

SELECT 'Migration 54 completed successfully!' as message;
