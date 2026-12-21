-- Migration 51: the Shared Drive sorted into Partner projects, Donation
-- appeals and Website.
--
-- Staff got lost between project proposals ("Project 7 — …") and fundraising
-- projects ("Fundraising 3 — …"), mixed in the Drive's root with overlapping
-- numbers and the website's folder beside them. The worker now keeps:
--
--   1. Partner projects/   P-0007 — <project name>/  1. Agreement  2. Reports  3. Photos & videos
--   2. Donation appeals/   A-0003 — <appeal title>/  Photos & videos
--   3. Website/            (the site-media tree, formerly "Website")
--
-- Folders are followed by id, so the worker renames and moves the existing
-- ones in place (drive_folders.reorganise). To avoid a Drive call per folder
-- on every pass it remembers what it last applied, as a hash of the folder's
-- name and parent:
--
--   project_proposals.drive_folder_applied     the project folder
--   fundraising_projects.drive_folder_applied  the appeal folder
--   drive_paths.name_applied                   the top-level folders
--
-- NULL means "not yet in the new layout": every existing folder is reorganised
-- once, a few per pass. A row whose name later changes (a new project name or
-- appeal title) no longer matches its hash and is renamed on the next pass.
--
-- The two category folders' ids are kept in drive_paths, beside the website's
-- folders, under the keys 'category/partner-projects' and
-- 'category/donation-appeals'.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS drive_folder_applied VARCHAR(64) NULL;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS drive_folder_applied VARCHAR(64) NULL;
ALTER TABLE drive_paths ADD COLUMN IF NOT EXISTS name_applied VARCHAR(64) NULL;

SELECT 'Migration 51 completed successfully!' as message;
