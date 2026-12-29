-- Migration 55: homepage slides in two languages with a run of dates, and the
-- email sign-up with confirmation.
--
-- Additive only (phase pre): the image that runs before this migration selects
-- none of these columns, so it keeps working while the new one starts. The dev
-- environment shares the production database and applies "pre" migrations when
-- it deploys, which is why nothing here may drop, rename or tighten a column.
--
-- slideshow_slides
--   title_ar, description_ar, cta_text_ar   the slide's words on the /ar site.
--                                           A slide without title_ar shows its
--                                           photo only there, under the fixed
--                                           Arabic heading.
--   starts_at, ends_at                      optional run of dates (UTC). Outside
--                                           it the public list leaves the slide
--                                           out, so a campaign slide comes down
--                                           on its own when the appeal ends.
--
-- subscriptions
--   email_source          where the address was given (home, footer, ramadan…).
--   email_confirm_token   single-use token mailed to the address; cleared once
--                         used. wants_email stays false until then, so the
--                         marketing audience (marketing/audience.py) only ever
--                         sees confirmed addresses.
--   email_confirm_sent_at when the last confirmation email was queued (resend
--                         throttle).
--   email_confirmed_at    when the visitor clicked the link.

ALTER TABLE slideshow_slides ADD COLUMN IF NOT EXISTS title_ar VARCHAR(255);
ALTER TABLE slideshow_slides ADD COLUMN IF NOT EXISTS description_ar TEXT;
ALTER TABLE slideshow_slides ADD COLUMN IF NOT EXISTS cta_text_ar VARCHAR(100);
ALTER TABLE slideshow_slides ADD COLUMN IF NOT EXISTS starts_at TIMESTAMP;
ALTER TABLE slideshow_slides ADD COLUMN IF NOT EXISTS ends_at TIMESTAMP;

ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS email_source VARCHAR(50);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS email_confirm_token VARCHAR(64);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS email_confirm_sent_at TIMESTAMP;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMP;
CREATE INDEX IF NOT EXISTS ix_subscriptions_email_confirm_token ON subscriptions (email_confirm_token);
