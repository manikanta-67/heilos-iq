# HEILOS IQ — Neon migration status

## Completed
- Neon Auth is enabled for the `neondb` database.
- Trusted origin includes `https://manikanta-67.github.io`.
- Neon Data API is enabled with Neon Auth as its identity provider and no default browser grants.
- The 12 core HEILOS IQ application tables have been created in Neon: organisations, organisation_members, customers, conversations, tickets, messages, commitments, resolutions, ticket_events, customer_memory_banks, memory_operations, and audit_events.
- Supporting server-side tables have also been created: recalliq_api_idempotency, recalliq_api_rate_limits, and recalliq_hindsight_outbox.
- Foreign keys connect application user IDs to `neon_auth."user"`; tenant relationships are enforced by relational constraints.
- SQL migration is stored at `neon/migrations/001_heilos_iq_core_schema.sql`.

## Not complete — do not advertise as live
The Next.js source still imports `@supabase/ssr` and `@supabase/supabase-js`. Existing API routes still use Supabase Auth, Supabase database queries, and Supabase RPCs. The Neon schema existing does not automatically redirect those requests.

The full application cutover still requires:
1. Replace Supabase auth handlers with the Managed Neon Auth Next.js server integration and browser client.
2. Replace all Supabase query/RPC calls with server-only Neon Postgres queries and equivalent tenant authorization.
3. Port and test the pending Hindsight outbox, rate-limit, idempotency, and atomic message-recording functions.
4. Add server-only production environment variables on a Next.js-capable host.
5. Run signup, sign-in, sign-out, session reload, protected-route, tenant-isolation, and assistant integration tests.

## Hosting
GitHub Pages can host only the static export. It cannot execute the Next.js API routes required for Neon database access and secure API keys. Keep GitHub as the source repository and Pages as a static preview if desired; deploy the full Next.js app to a server-capable host such as Render. Never place a Neon database connection string, Gemini key, or Hindsight key in `NEXT_PUBLIC_*` variables or browser code.

## Safety
The original Supabase project has not been deleted or modified. The Neon schema is empty of customer records at migration time. Do not remove Supabase credentials or switch production traffic until the server-side migration and end-to-end tests pass.


## Important verification warning
The current Neon DDL is an initial application-schema scaffold, not yet a certified byte-for-byte or constraint-for-constraint port of the three live Supabase baseline migrations. The live Supabase table inventory was inspected, but the baseline migration SQL was not present in this repository. Before production use, compare every Neon column, default, constraint, index, trigger, permission and tenant-security rule against the source project and add the missing transactional RPC equivalents. The Neon tables currently have no customer records.


## Follow-up database hardening (2026-12-20)
- Enabled RLS on all 15 public tables in Neon: 12 core application tables plus 3 private internal tables.
- Applied 35 tenant policies across the 12 application tables: organisation membership controls reads, owner/admin/agent roles control writes, and owner/admin roles control deletes. Internal tables have RLS enabled but intentionally have no browser policies.
- Granted only the required least-privilege Data API access on the 12 application tables to the authenticated role. Internal idempotency, rate-limit and Hindsight outbox tables have no browser grants.
- Verified with information_schema/pg_catalog that all 15 public tables have RLS enabled; the 12 application tables have 35 policies, while the three internal tables have no policies or browser grants.
- Added `neon/migrations/003_tenant_rls_policies.sql` to the migration branch.
- Neon schema still has extra compatibility columns `timezone` and `slug` on organisations; both have defaults so existing inserts do not need to supply them. This is not a strict column-for-column match.

## Verified Neon preview state (2026-12-23)

A read-only inspection of `preview/neon-auth-migration` confirmed:

- All 15 public tables (12 application tables plus 3 internal tables) have RLS enabled.
- The 12 application tables have 35 tenant policies in the current preview branch. The internal idempotency, rate-limit and Hindsight outbox tables intentionally have no browser policies or grants.
- No `anonymous` role has direct SELECT privileges on public tables.
- The five application RPCs (`recalliq_cloud_readiness`, organisation/customer/ticket creation, and message+outbox recording) are executable by `authenticated`, not `anonymous`.
- The four private routines (outbox claim/complete/fail and durable rate limiting) are executable only by the database owner. Their function definitions use an empty search path.
- The database already contains these nine function definitions. Their previously missing repository source is now captured in `neon/migrations/002_tenant_rpcs_and_worker_functions.sql`; `neon/migrations/README.md` documents the order.

This verified preview database state does not yet power the production application; the Next.js production application continues using Supabase Auth and Supabase data APIs until a separately tested cutover.

This is a verification of the Neon preview branch only. It does not establish that the application uses Neon, that the existing Supabase accounts are migrated, or that customer data has been copied. The current production application still uses Supabase Auth and Supabase data APIs. Do not route production traffic to Neon yet.

## Remaining cutover
The application package and API routes still import Supabase packages. The Neon SDK compatibility route is documented, but it has not yet been installed or tested in this repository. Do not remove Supabase dependencies or credentials until all server auth, query, RPC, worker and browser flows are ported and tested. Render blueprint exists but a Render connection and actual deployment are still required.
