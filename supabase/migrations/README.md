# Supabase migration safety

The existing connected RecallIQ project has three baseline migrations and a live schema. The additive application migration is deliberately **not** in this directory.

It is stored at:

`supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql`

This keeps normal `supabase db push` from automatically applying unverified DDL to the production project. First create or use an isolated development database with the same three baseline migrations, inspect the pending SQL, apply it only there, and run `supabase/tests/recalliq_security_smoke.sql`. Run the full authenticated multi-tenant acceptance suite before moving the migration into `supabase/migrations/` for a controlled deployment.

Do not copy the pending migration into the production migration directory or apply it to the live RecallIQ project until the branch validation is complete and the release owner has explicitly approved the migration.
