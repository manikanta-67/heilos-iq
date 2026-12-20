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
- Enabled RLS on all 12 core application tables in Neon.
- Applied 39 tenant policies: organisation membership controls reads, owner/admin/agent roles control writes, and owner/admin roles control deletes. Organisation creation and initial-owner membership use explicit creator checks.
- Granted Data API access only to the 12 core tables for the authenticated role. Internal idempotency, rate-limit and Hindsight outbox tables remain unavailable to browser roles.
- Follow-up hardening on 2026-12-20 enabled RLS on all three internal support tables, deliberately added no browser-facing policies, and explicitly revoked all table privileges from PUBLIC, anonymous and authenticated. A catalog verification confirmed RLS is enabled, policy count is zero, and neither browser role has table privileges.
- Added `neon/migrations/003_tenant_rls_policies.sql` for the core tenant policies and `neon/migrations/004_internal_support_table_rls.sql` for the private support-table controls.
- Neon schema still has extra compatibility columns `timezone` and `slug` on organisations; both have defaults so existing inserts do not need to supply them. This is not a strict column-for-column match.

## Remaining cutover
The application package and API routes still import Supabase packages. The Neon SDK compatibility route is documented, but it has not yet been installed or tested in this repository. Do not remove Supabase dependencies or credentials until all server auth, query, RPC, worker and browser flows are ported and tested. Render hosts the full Next.js application. Its current source still uses Supabase for authentication and database operations; the Neon application cutover is not complete. Render auto-deploy is disabled, so code changes require a deliberate manual deployment.
