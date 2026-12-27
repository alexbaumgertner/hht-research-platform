# Migration 008: extended trial metadata ("Recruiting now")

Part of spec 008, User Story 1. File: `apps/web/scripts/sql/008-trial-metadata.sql` (idempotent).
Why a SQL file and not `pnpm db:migrate`: see [migration 014](./014-embed-source.md).

| Table                                             | Change                                                                                                                                                     |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publications`                                    | 8 nullable `trial_metadata_*` columns: start date, primary completion date, enrolment, sponsor, healthy volunteers, criteria text, has results, update day |
| `publications_trial_metadata_interventions` (new) | type and name of each tested intervention                                                                                                                  |
| `publications_trial_metadata_sites` (new)         | country, city, facility and status of each site                                                                                                            |

Additive: no existing row changes. Checked on local PostgreSQL 16: this file and `ensure-schema`
produce an identical schema from the previous one. The agent has not run it on any Neon database.

**Merging applies it too.** `ensure-schema` runs in the Vercel production build and pushes additive
changes on its own. Run the SQL first if you want the change to be explicit.

## How to run it (owner)

1. Neon branch of production first, then production, with the direct (non-pooled) connection string:

   ```bash
   psql "$BRANCH_URL" -v ON_ERROR_STOP=1 -f apps/web/scripts/sql/008-trial-metadata.sql
   ```

2. Merge the PR and wait until **both** the web app and the worker image are deployed.
3. Fill in trials that are already on the feed. The existing script re-reads every feed trial from the
   registry with the new fields (it also refreshes PubMed dates and abstracts, as before):

   ```bash
   gcloud run jobs execute "$JOB_NAME" --region="$REGION" \
     --args=dist/scripts/backfill-source-metadata.js --wait
   ```

Until step 3, the filter already works (it uses the stored recruitment status), but cards of older
trials do not show what is being tested.

Rollback: drop the two new tables and the eight columns; all are optional.
