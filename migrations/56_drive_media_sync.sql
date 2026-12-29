-- Migration 56: the Drive is the source of truth for project media.
--
-- drive_media_sync.py compares each project's Drive folder with the site. A
-- media asset whose Drive file has left every project folder (trashed, or put
-- aside in "_To check") is hidden from the site, never deleted. These two
-- columns remember that the sync hid it, and what it was before, so that it
-- comes back exactly as it was if the file returns to a project folder.
--
--   drive_hidden_at       when the sync hid it; NULL = not hidden by the sync
--   drive_hidden_status   its status before (public | submitted)
--
-- Additive only (phase pre): the running image selects neither column.

ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS drive_hidden_at TIMESTAMP;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS drive_hidden_status VARCHAR(20);
