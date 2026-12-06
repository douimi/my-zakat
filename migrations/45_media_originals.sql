-- Migration 45: keep the file a staff member actually uploaded.
--
-- The media library re-encodes every upload (images to a 1920 px JPEG, videos
-- to H.264 <= 1080p) and used to store only that web copy. From now on the
-- untouched bytes are stored too, under a private key that no public route
-- serves, and can be downloaded as-is by the owner, admins and managers.
--
-- NULL original_key = an asset uploaded before this migration: its original
-- was never kept and cannot be recovered.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS original_key VARCHAR(500) NULL;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS original_content_type VARCHAR(100) NULL;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS original_size_bytes BIGINT NULL;

SELECT 'Migration 45 completed successfully!' as message;
