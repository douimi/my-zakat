-- Migration 53: impact reports, the public account of what a project achieved.
--
-- Staff write one from the admin, on a Partner project (P-0007, a row of
-- project_proposals) or a Donation appeal (A-0003, a row of
-- fundraising_projects), and publish it. Once published it is shown with the
-- project on the public site (GET /api/field-projects and the two detail
-- endpoints). A draft never leaves the admin.
--
-- Not the partner's completion report (proposal_reports): that one is the
-- team's private account to MyZakat. This one is what MyZakat tells donors.
--
--   exactly one target    project_id XOR fundraising_project_id (CHECK)
--   one report per target UNIQUE on each target column (NULLs never collide)
--   text                  plain text, blank lines between paragraphs; English
--                         and optional Arabic (*_ar), picked per locale
--   key figures           optional typed columns, hidden on the site when
--                         empty or zero
--
-- Deleting the project deletes its report (ON DELETE CASCADE).
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

CREATE TABLE IF NOT EXISTS impact_reports (
    id                      SERIAL PRIMARY KEY,
    project_id              INTEGER NULL UNIQUE
                            REFERENCES project_proposals (id) ON DELETE CASCADE,
    fundraising_project_id  INTEGER NULL UNIQUE
                            REFERENCES fundraising_projects (id) ON DELETE CASCADE,

    title                   VARCHAR(200) NOT NULL,
    title_ar                VARCHAR(200) NULL,
    summary                 VARCHAR(600) NULL,
    summary_ar              VARCHAR(600) NULL,
    body                    TEXT NULL,
    body_ar                 TEXT NULL,

    people_reached          INTEGER NULL,
    people_unit             VARCHAR(20) NULL,
    amount_spent_cents      BIGINT NULL,
    delivered_on            DATE NULL,
    location                VARCHAR(200) NULL,

    status                  VARCHAR(20) NOT NULL DEFAULT 'draft',
    published_at            TIMESTAMP NULL,

    created_by              INTEGER NULL REFERENCES users (id) ON DELETE SET NULL,
    updated_by              INTEGER NULL REFERENCES users (id) ON DELETE SET NULL,
    created_at              TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMP NOT NULL DEFAULT NOW(),

    CONSTRAINT ck_impact_reports_one_target
        CHECK ((project_id IS NULL) <> (fundraising_project_id IS NULL)),
    CONSTRAINT ck_impact_reports_status
        CHECK (status IN ('draft', 'published'))
);

-- The public list reads every published report in one query.
CREATE INDEX IF NOT EXISTS idx_impact_reports_published
    ON impact_reports (status) WHERE status = 'published';

SELECT 'Migration 53 completed successfully!' as message;
