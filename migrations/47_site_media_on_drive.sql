-- Migration 47: the website's media stored in Google Drive.
--
-- Every image and video the public site shows (slideshow, stories, events,
-- gallery, programs, testimonials, media library, sponsorship photos) can live
-- in the organisation's Shared Drive instead of the server's MinIO. Their URLs
-- do not change: a content row still holds /api/uploads/media/images/<name>,
-- and s3_service looks the object key up here to find the Drive file.
--
-- A key with no row here is still in MinIO, which is what makes the move
-- incremental and reversible: delete a row and the MinIO copy (kept until the
-- move is confirmed) is served again. See
-- docs/superpowers/specs/2026-12-08-google-drive-project-folders-design.md.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

CREATE TABLE IF NOT EXISTS drive_objects (
    object_key     VARCHAR(500) PRIMARY KEY,
    drive_file_id  VARCHAR(128) NOT NULL,
    size_bytes     BIGINT NOT NULL,
    content_type   VARCHAR(100) NULL,
    md5            VARCHAR(64) NULL,
    section        VARCHAR(100) NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_drive_objects_file ON drive_objects (drive_file_id);

-- The website's folders in Drive ("Website/Slideshow", …), by path, so each
-- is created once and then found by id.
CREATE TABLE IF NOT EXISTS drive_paths (
    path        VARCHAR(300) PRIMARY KEY,
    folder_id   VARCHAR(128) NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

SELECT 'Migration 47 completed successfully!' as message;
