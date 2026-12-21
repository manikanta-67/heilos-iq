# HEILOS IQ — Neon migration status

## Current state

The application migration is being developed on the separate Git branch `neon-repair`. It is not yet the code deployed by the Render service. Do not treat a successful Render build of the older branch as proof that the Neon cutover is complete.

The Neon preview branch used for this migration is `preview/neon-auth-migration` (`br-plain-cloud-bff392eu`) in project `tiny-grass-47100818`.

## Neon preview branch — completed

- Managed Neon Auth is enabled for database `neondb`.
- Email/password sign-in is enabled.
- The Render origin `https://heilos-iq-3cdq.onrender.com` and GitHub Pages preview origin are trusted.
- Neon Data API is enabled and verifies JWTs issued by Neon Auth.
- All 15 application tables have row-level security enabled.
- Tenant policies are installed on the application tables.
- The application RPCs for organisation/customer/ticket creation, message recording, rate limiting and Hindsight outbox processing are installed.
- The database readiness function reports the application schema, policies and required functions ready.
- The unique mapping index for one customer memory bank per organisation/customer is installed.
- The Neon-specific, reproducible SQL is stored at `neon/migrations/003_tenant_rls_policies.sql` and `neon/migrations/004_neon_recalliq_application_security.sql`.

These changes were applied only to the preview branch. The Neon production branch has not been altered by this migration work.

## Application migration — validation in progress

The `neon-repair` branch contains:

1. Managed Neon Auth server setup using `@neon/auth`.
2. The Neon Auth catch-all API handler and same-origin sign-in, sign-up, session and sign-out endpoints.
3. A Supabase-compatible Neon Data API client so existing application query/RPC shapes can be preserved while database requests are protected by Neon Auth JWTs and RLS.
4. A separate, allowlisted server-only database-owner adapter for the rate limiter, customer memory-bank mapping and Hindsight worker/outbox operations.
5. A separate database readiness endpoint at `/api/health/ready`; Render's liveness endpoint remains independent of database outages.
6. CI workflows for the lockfile and the full frontend/release validation suite.

The previous Supabase SQL file remains in `supabase/pending-migrations/` as a historical source. The Neon migration in `neon/migrations/004_neon_recalliq_application_security.sql` is the adapted version for Neon roles and identity helpers.

## Required Render environment

Set these on the Render service before deploying the repair branch:

- `NEON_AUTH_BASE_URL`: base URL for the same Neon branch used by the application.
- `NEON_DATA_API_URL`: Data API URL for that exact database branch.
- `NEON_AUTH_COOKIE_SECRET`: server-only random secret of at least 32 bytes.
- `DATABASE_URL`: server-only Neon connection string for that same branch; use a pooled connection string for the app's request traffic.
- `GEMINI_API_KEY` and `GEMINI_MODEL`: server-side assistant configuration.
- `HINDSIGHT_API_KEY` and `HINDSIGHT_BASE_URL`: only when tenant memory is deliberately enabled.
- `MEMORY_WORKER_TOKEN`: server-side worker secret of at least 32 random bytes when the scheduled Hindsight worker is enabled.

Never expose any of these secrets through `NEXT_PUBLIC_*`, browser code, source control or chat. The Neon URLs are configuration values; the cookie secret and database connection string are confidential.

## Deployment gate

Before moving the repair branch onto the Render deployment branch:

- `pnpm install --frozen-lockfile` must pass.
- The full `pnpm check:frontend` quality gate must pass.
- The Render build and startup must succeed.
- `/api/health` must return HTTP 200.
- `/api/health/ready` must confirm a live database connection.
- Verify signup, sign-in, sign-out and session restoration.
- Verify tenant isolation and every API route used by the cloud workspace.
- Verify the assistant with Gemini, and verify Hindsight only if its optional integration is enabled.

No production SQL migration is to be applied until preview validation succeeds. No zero-error guarantee is possible; operational monitoring and a non-free always-on hosting plan are required to reduce future downtime.

## Hosting boundary

GitHub Pages is a static preview and cannot execute Next.js API routes, hold server secrets, or run database/AI/worker operations. The complete application requires the server-capable Render deployment. The Render service is currently on the Free plan and may sleep while inactive, so first requests after idle periods can be delayed.
