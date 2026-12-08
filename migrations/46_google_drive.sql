-- Migration 46: Google Drive project folders.
--
-- Every approved project proposal gets a folder in the organisation's Shared
-- Drive; report attachments and project media land there. See
-- docs/superpowers/specs/2026-12-08-google-drive-project-folders-design.md.
--
-- Drive objects are referenced by id, never by name: a folder renamed or moved
-- in Drive keeps working. All columns are nullable: NULL = "not in Drive yet",
-- which is the state of everything before this migration and of every
-- deployment without the Google setup.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS drive_folder_id VARCHAR(128) NULL;
ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS drive_media_folder_id VARCHAR(128) NULL;
ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS drive_reports_folder_id VARCHAR(128) NULL;
ALTER TABLE project_proposals ADD COLUMN IF NOT EXISTS drive_agreement_folder_id VARCHAR(128) NULL;

ALTER TABLE proposal_reports ADD COLUMN IF NOT EXISTS drive_folder_id VARCHAR(128) NULL;

-- A Drive-only attachment has no MinIO object: exactly one of object_key and
-- drive_file_id is set (enforced by the application, which writes them).
ALTER TABLE proposal_report_attachments ADD COLUMN IF NOT EXISTS drive_file_id VARCHAR(128) NULL;
ALTER TABLE proposal_report_attachments ALTER COLUMN object_key DROP NOT NULL;

ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS drive_file_id VARCHAR(128) NULL;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS drive_md5 VARCHAR(64) NULL;
-- 'site' = uploaded through the site; 'drive' = dropped into a project folder
-- in Drive and imported (phase 2).
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS source VARCHAR(10) NOT NULL DEFAULT 'site';
CREATE UNIQUE INDEX IF NOT EXISTS uq_media_assets_drive_file_id
    ON media_assets (drive_file_id) WHERE drive_file_id IS NOT NULL;

ALTER TABLE proposal_agreements ADD COLUMN IF NOT EXISTS drive_file_id VARCHAR(128) NULL;

-- One row per resumable upload from the portal. session_uri can write to the
-- file by itself, so it is never serialised; the client holds a separate
-- secret, stored here only as a SHA-256 hash.
CREATE TABLE IF NOT EXISTS drive_uploads (
    id                VARCHAR(32) PRIMARY KEY,
    secret_hash       VARCHAR(64) NOT NULL,
    purpose           VARCHAR(30) NOT NULL,
    proposal_id       INTEGER NOT NULL REFERENCES project_proposals (id) ON DELETE CASCADE,
    report_id         INTEGER NULL REFERENCES proposal_reports (id) ON DELETE CASCADE,
    filename          VARCHAR(255) NOT NULL,
    size_bytes        BIGINT NOT NULL,
    content_type      VARCHAR(100) NULL,
    kind              VARCHAR(20) NULL,
    session_uri       TEXT NULL,
    bytes_received    BIGINT NOT NULL DEFAULT 0,
    status            VARCHAR(20) NOT NULL DEFAULT 'open',
    drive_file_id     VARCHAR(128) NULL,
    attachment_id     INTEGER NULL REFERENCES proposal_report_attachments (id) ON DELETE SET NULL,
    error             TEXT NULL,
    created_by_email  VARCHAR(255) NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMP NOT NULL DEFAULT NOW(),
    expires_at        TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drive_uploads_report ON drive_uploads (report_id);
CREATE INDEX IF NOT EXISTS idx_drive_uploads_status ON drive_uploads (status, expires_at);

-- Phase 2: where the Drive Changes poller stopped. One row.
CREATE TABLE IF NOT EXISTS drive_sync_state (
    id          INTEGER PRIMARY KEY,
    page_token  VARCHAR(256) NULL,
    updated_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

SELECT 'Migration 46 completed successfully!' as message;
