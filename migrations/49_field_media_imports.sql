-- Migration 49: photos and videos from the field, on their way to review.
--
-- The field teams (portal) and field staff (admin accounts) send photos and
-- videos straight into the project's Drive folder through resumable uploads.
-- Each finished upload becomes a media_imports row; the worker turns it into a
-- media library asset (web copy, thumbnail, metadata stripped) waiting for
-- review. The original stays in Drive.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

-- An upload by a staff member may not belong to any dossier.
ALTER TABLE drive_uploads ALTER COLUMN proposal_id DROP NOT NULL;
ALTER TABLE drive_uploads ADD COLUMN IF NOT EXISTS owner_user_id INTEGER NULL
    REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS media_imports (
    id                 SERIAL PRIMARY KEY,
    source             VARCHAR(20) NOT NULL,          -- portal | staff
    proposal_id        INTEGER NULL REFERENCES project_proposals (id) ON DELETE SET NULL,
    owner_id           INTEGER NULL REFERENCES users (id) ON DELETE SET NULL,
    uploaded_by_email  VARCHAR(255) NULL,
    drive_file_id      VARCHAR(128) NOT NULL,
    filename           VARCHAR(255) NOT NULL,
    size_bytes         BIGINT NOT NULL,
    content_type       VARCHAR(100) NULL,
    kind               VARCHAR(20) NOT NULL,          -- image | video
    caption            TEXT NULL,
    status             VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending | processing | done | failed
    error              TEXT NULL,
    attempts           INTEGER NOT NULL DEFAULT 0,
    asset_id           INTEGER NULL REFERENCES media_assets (id) ON DELETE SET NULL,
    created_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_media_imports_status ON media_imports (status, id);
CREATE INDEX IF NOT EXISTS idx_media_imports_proposal ON media_imports (proposal_id);

SELECT 'Migration 49 completed successfully!' as message;
