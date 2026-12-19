# Pending RecallIQ additive migration

This directory is not auto-discovered by the Supabase CLI. The SQL is proposed for an isolated test environment only.

Before promoting it:

1. Recreate the baseline schema using the three migrations already recorded on the connected RecallIQ project.
2. Review the full SQL and generated DDL diff.
3. Apply it to an isolated database/branch, never directly to production.
4. Run `supabase/tests/recalliq_security_smoke.sql`.
5. Run signed-in create/list/read flows with two test users in different organisations, including negative cross-tenant tests.
6. Run outbox retries, lease expiry, idempotency replay/conflict, audit trigger and Hindsight retain/recall tests.
7. Obtain approval before moving it into the auto-discovered `supabase/migrations/` directory.

No claim of live migration success is made in this package.
