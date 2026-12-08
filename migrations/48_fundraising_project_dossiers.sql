-- Migration 48: which field dossiers carry out a fundraising project.
--
-- A fundraising project (what donors see) is carried out on the ground by one
-- or more project proposals (the field teams' dossiers). The photos and videos
-- the teams send are filed under their dossier; once the fundraising project is
-- completed, its public page shows the published ones. One fundraising project,
-- any number of dossiers; a dossier serves at most one project.
--
-- ON DELETE SET NULL: deleting a fundraising project must not touch the field
-- record or its media.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_name = 'project_proposals' AND column_name = 'fundraising_project_id'
    ) THEN
        ALTER TABLE project_proposals ADD COLUMN fundraising_project_id INTEGER NULL;
        ALTER TABLE project_proposals
            ADD CONSTRAINT fk_project_proposals_fundraising_project_id
            FOREIGN KEY (fundraising_project_id)
            REFERENCES fundraising_projects (id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_project_proposals_fundraising_project
    ON project_proposals (fundraising_project_id)
 WHERE fundraising_project_id IS NOT NULL;

SELECT 'Migration 48 completed successfully!' as message;
