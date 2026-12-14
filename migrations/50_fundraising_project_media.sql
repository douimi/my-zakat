-- Migration 50: photos and videos filed under a fundraising project.
--
-- Until now a photo or video could only document a project proposal
-- (media_assets.project_id). Field staff now also file media under a
-- fundraising project, and the homepage shows both kinds of project with
-- their published photos and videos.
--
-- An asset lives in at most one folder: a proposal (project_id) or a
-- fundraising project (fundraising_project_id), never both. The application
-- enforces it (routers/media_library.py), as it already does the folder rule.
--
-- A fundraising project gets its own Drive folder, with a "Photos & videos"
-- subfolder, created on first use.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS fundraising_project_id INTEGER NULL
    REFERENCES fundraising_projects (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_media_assets_fundraising_project
    ON media_assets (fundraising_project_id) WHERE fundraising_project_id IS NOT NULL;

ALTER TABLE media_imports ADD COLUMN IF NOT EXISTS fundraising_project_id INTEGER NULL
    REFERENCES fundraising_projects (id) ON DELETE SET NULL;

ALTER TABLE drive_uploads ADD COLUMN IF NOT EXISTS fundraising_project_id INTEGER NULL
    REFERENCES fundraising_projects (id) ON DELETE SET NULL;

ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS drive_folder_id VARCHAR(128) NULL;
ALTER TABLE fundraising_projects ADD COLUMN IF NOT EXISTS drive_media_folder_id VARCHAR(128) NULL;

SELECT 'Migration 50 completed successfully!' as message;
