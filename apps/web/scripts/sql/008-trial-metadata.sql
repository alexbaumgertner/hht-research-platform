-- Spec 008 (Clinical Trials, US1): extended trial metadata.
-- Additive: 8 nullable columns on publications and 2 child tables; no backfill, no row changes.
-- Idempotent; a no-op once ensure-schema has applied the same change. Run BEFORE merging
-- (first on a Neon branch of production, then on production). NOT executed by the agent.
-- See docs/migrations/008-trial-metadata.md.

BEGIN;

ALTER TABLE publications
  ADD COLUMN IF NOT EXISTS trial_metadata_start_date varchar,
  ADD COLUMN IF NOT EXISTS trial_metadata_primary_completion_date varchar,
  ADD COLUMN IF NOT EXISTS trial_metadata_enrollment_count numeric,
  ADD COLUMN IF NOT EXISTS trial_metadata_sponsor varchar,
  ADD COLUMN IF NOT EXISTS trial_metadata_healthy_volunteers boolean,
  ADD COLUMN IF NOT EXISTS trial_metadata_eligibility_criteria varchar,
  ADD COLUMN IF NOT EXISTS trial_metadata_has_results boolean,
  ADD COLUMN IF NOT EXISTS trial_metadata_registry_updated_at timestamp(3) with time zone;

CREATE TABLE IF NOT EXISTS publications_trial_metadata_interventions (
  _order integer NOT NULL,
  _parent_id integer NOT NULL,
  id varchar PRIMARY KEY NOT NULL,
  type varchar,
  name varchar,
  CONSTRAINT publications_trial_metadata_interventions_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES publications(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS publications_trial_metadata_interventions_order_idx
  ON publications_trial_metadata_interventions USING btree (_order);
CREATE INDEX IF NOT EXISTS publications_trial_metadata_interventions_parent_id_idx
  ON publications_trial_metadata_interventions USING btree (_parent_id);

CREATE TABLE IF NOT EXISTS publications_trial_metadata_sites (
  _order integer NOT NULL,
  _parent_id integer NOT NULL,
  id varchar PRIMARY KEY NOT NULL,
  country varchar,
  city varchar,
  facility varchar,
  status varchar,
  CONSTRAINT publications_trial_metadata_sites_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES publications(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS publications_trial_metadata_sites_order_idx
  ON publications_trial_metadata_sites USING btree (_order);
CREATE INDEX IF NOT EXISTS publications_trial_metadata_sites_parent_id_idx
  ON publications_trial_metadata_sites USING btree (_parent_id);

COMMIT;
