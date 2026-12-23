# HEILOS IQ — Neon migrations

These SQL files describe the Neon preview schema for the planned identity and
database cutover. They are **not** an instruction to switch production traffic.

## Order

1. `001_heilos_iq_core_schema.sql` — core tenant tables and private infrastructure.
2. `002_tenant_rpcs_and_worker_functions.sql` — tenant-checked, idempotent app
   RPCs, private Hindsight outbox worker routines, durable rate limiting, and
   explicit execute grants.
3. `003_tenant_rls_policies.sql` — Neon Auth-backed row-level security and
   least-privilege authenticated-role table grants.
4. `004_least_privilege_preview_repair.sql` — idempotently removes inherited
   broad grants and the direct-organisation-insert policy from an already
   provisioned preview branch. It is safe to re-run and does not modify rows.

Run migrations with the database owner on a disposable Neon branch cloned from
the intended baseline. Do not apply them to production until the source schema,
all constraints/indexes/triggers, permissions, and transactional semantics have
been reconciled against the existing Supabase baseline and the acceptance suite
has passed.

## Permission boundary

- Browser-facing application RPCs are callable only by Neon Auth's
  `authenticated` role. They validate `auth.user_id()`, membership, role,
  input bounds, and idempotency within the transaction.
- Outbox claim/complete/fail and durable rate-limit functions are revoked from
  `PUBLIC`, `anonymous`, and `authenticated`; they are intended for a
  trusted server connection using the database owner role.
- The idempotency, rate-limit, and Hindsight outbox tables are private to the
  server. Do not grant direct Data API access to them.
- The SQL uses `SET search_path TO ''` for fixed object resolution. Do not
  remove this property from privileged functions.

## Important distinction

The `002` file records the functions verified in the Neon migration preview on
2026-12-23. Its presence in Git does not mean the Next.js application uses Neon.
The current app still uses Supabase Auth, Supabase queries and Supabase RPCs.
Keep those production credentials and routes in place until the full Neon auth,
data, worker and account-migration paths are implemented and tested.
