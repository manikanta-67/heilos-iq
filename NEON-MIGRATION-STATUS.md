# HEILOS IQ — Neon migration status

## Current state

The application code cutover is being validated on the separate Git branch `neon-repair`. It has not yet been merged into the branch used by Render. Do not treat the existing Render build as proof that the new Neon application release has passed.

Neon project: `tiny-grass-47100818`.
Production branch: `production` (`br-calm-dawn-bfhx6pes`).
Preview branch used for migration validation: `preview/neon-auth-migration` (`br-plain-cloud-bff392eu`).

## Neon database — preview and production prepared

The Neon-specific migration was applied first to preview and then to production.

- Managed Neon Auth is enabled on both branches.
- Email/password authentication and sign-up are enabled.
- The Render origin `https://heilos-iq-3cdq.onrender.com` is trusted by production Neon Auth.
- Neon Data API is enabled with Neon Auth as its identity provider.
- All 15 application tables have row-level security enabled.
- Tenant policies are installed; anonymous table access is not granted.
- The application RPCs for organisation/customer/ticket creation, message recording, rate limiting and Hindsight outbox processing are installed.
- The database readiness function reports `schemaReady=true`, `rlsReady=true` and `functionsReady=true` on production.
- The organisation slug constraint/default and customer-memory-bank uniqueness index are installed.
- Production and preview now have matching public-schema column fingerprints and policy sets.

A production snapshot was created before the production migration:
- Snapshot: `snap-orange-water-bfw33nvm`
- Name: `HEILOS-IQ-before-Neon-cutover-2026-12-21`
- Retention expiry: 2026-12-28 18:00 UTC

Production application tables and Neon Auth users were empty when checked before migration. The migration was additive/security-hardening work; no customer rows were deleted.

## Application migration — validation in progress

The `neon-repair` branch contains:

1. Managed Neon Auth server setup using `@neon/auth`.
2. The Managed Auth catch-all handler and same-origin sign-in, sign-up, session and sign-out endpoints.
3. A Supabase-compatible Neon Data API client to preserve existing application query/RPC shapes while requests use Neon Auth and RLS.
4. A server-only allowlisted PostgreSQL adapter for the rate limiter, customer-memory-bank mapping and Hindsight outbox worker.
5. A separate database readiness endpoint at `/api/health/ready`; Render's liveness endpoint remains independent of transient database outages.
6. CI workflows for lockfile generation and full source, security, type, build and browser validation.
7. Updated cloud UI text and deployment/authentication documentation.

The previous Supabase SQL remains under `supabase/pending-migrations/` as a historical source. The Neon-specific, reproducible SQL is stored at `neon/migrations/003_tenant_rls_policies.sql` and `neon/migrations/004_neon_recalliq_application_security.sql`.

The latest full GitHub Actions validation is in progress. Earlier checks passed the source, API/security, domain TypeScript and application TypeScript stages; the final production build and Playwright browser suite still need a completed green result.

## Render environment and deployment

Render has the Neon Auth URL, Data API URL, cookie-signing secret and a Neon database URL saved as server-side environment variables without triggering a deploy. Before the new code is deployed, verify these three branch-scoped values point to production, not preview:

- `NEON_AUTH_BASE_URL`
- `NEON_DATA_API_URL`
- `DATABASE_URL`

The cookie-signing secret is server-only and at least 32 bytes. Never put it or the database URL in source control or a `NEXT_PUBLIC_*` variable.

Render currently deploys branch `neon-auth-migration`, has auto-deploy disabled, and uses the Free plan. The code is not yet promoted from `neon-repair` to that branch. After CI is green, merge the repair branch, set the production Neon values, manually deploy, and verify both `/api/health` and `/api/health/ready`.

Hindsight tenant retention remains optional and disabled unless `HINDSIGHT_ENABLE_TENANT_MEMORY=true` plus a worker token and scheduled worker are configured. The live assistant still requires successful Gemini integration checks.

## Release gate

Before calling the website fully operational:

- `pnpm install --frozen-lockfile` passes.
- `pnpm check:frontend` completes successfully, including the production build and Playwright tests.
- Render builds the repair branch and Next.js reports Ready.
- `/api/health` returns HTTP 200.
- `/api/health/ready` confirms the production Neon database connection.
- Verify signup, sign-in, sign-out and session restoration.
- Verify organisation isolation and the cloud workspace customer/case/message flows.
- Verify one live Gemini assistant request.
- Verify Hindsight retain/recall only if its optional integration is enabled and scheduled.

No deployment can guarantee that no future error will ever occur. The current Render Free plan can sleep after inactivity; always-on uptime requires an always-on hosting plan and its associated cost.
