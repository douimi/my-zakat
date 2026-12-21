-- Migration 52: folders staff made by hand in the Shared Drive, filed under a
-- project and their photos and videos brought into the site.
--
-- Staff created folders directly in the Drive's root for projects that were
-- already done, which the site knew nothing about. The admin page "Drive
-- folders to file" lists every folder in the root that the site does not
-- track, and files one of them:
--
--   attach  under an existing partner project (P-0007) or donation appeal
--           (A-0003) that has no Drive folder yet: the folder becomes its
--           folder, and the worker moves and renames it into the layout;
--   merge   under one that already has a folder: the folder is moved into
--           that record's "Photos & videos";
--   create  as a new donation appeal, status completed, with its own public
--           page.
--
-- Each filing is a drive_folder_filings row. The worker walks the folder's
-- tree once (drive_filing.scan_pending) and queues every photo and video as a
-- media_imports row, skipping files already imported (keyed on the Drive file
-- id); media_imports.py then makes the web copies, a few per minute, as for
-- field uploads. `publish` = the admin chose "publish right away" instead of
-- the review queue.
--
-- A completed appeal made this way may have no goal (goal_cents = 0: the
-- public page then shows no progress bar) and carries where it took place and
-- when it was finished, shown on its card and page.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

CREATE TABLE IF NOT EXISTS drive_folder_filings (
    id                      SERIAL PRIMARY KEY,
    folder_id               VARCHAR(128) NOT NULL,
    folder_name             VARCHAR(255) NOT NULL,
    action                  VARCHAR(10)  NOT NULL,           -- attach | merge | create
    proposal_id             INTEGER NULL REFERENCES project_proposals (id) ON DELETE SET NULL,
    fundraising_project_id  INTEGER NULL REFERENCES fundraising_projects (id) ON DELETE SET NULL,
    publish                 BOOLEAN NOT NULL DEFAULT FALSE,
    status                  VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending | scanning | done | failed
    attempts                INTEGER NOT NULL DEFAULT 0,
    images_queued           INTEGER NOT NULL DEFAULT 0,
    videos_queued           INTEGER NOT NULL DEFAULT 0,
    skipped                 INTEGER NOT NULL DEFAULT 0,
    error                   TEXT NULL,
    created_by_id           INTEGER NULL REFERENCES users (id) ON DELETE SET NULL,
    created_at              TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_drive_folder_filings_status ON drive_folder_filings (status, id);
CREATE INDEX IF NOT EXISTS idx_drive_folder_filings_folder ON drive_folder_filings (folder_id);

ALTER TABLE media_imports ADD COLUMN IF NOT EXISTS publish BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE media_imports ADD COLUMN IF NOT EXISTS filing_id INTEGER NULL
    REFERENCES drive_folder_filings (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_media_imports_drive_file ON media_imports (drive_file_id);
CREATE INDEX IF NOT EXISTS idx_media_imports_filing ON media_imports (filing_id);

ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS location VARCHAR(200) NULL;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS completed_on DATE NULL;

SELECT 'Migration 52 completed successfully!' as message;
