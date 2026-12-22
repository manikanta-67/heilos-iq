# HEILOS IQ authentication, cloud API and deployment

## Production architecture

The production application is a Next.js server on Render. Neon provides Managed Auth and PostgreSQL. Gemini provides answer generation. Hindsight is a separate external memory provider.

The public static GitHub Pages site is a preview only. It cannot execute the application's server routes, database access, Gemini requests or Hindsight worker. The full application is served from the Render URL.

## Authentication

- `@neon/auth/next/server` creates the server-side Managed Auth handler.
- `app/api/auth/[...path]/route.ts` forwards the supported Better Auth requests to Neon.
- `@neon/auth/next` is used by the browser sign-in, sign-up and sign-out controls.
- `app/api/auth/session` returns only a minimal identity summary. It never returns tokens.
- Protected route handlers independently load the verified Neon session and enforce membership/role and tenant-scoped data access.
- Neon Auth cookies are managed by the SDK. Keep the application cookie secret server-only.

Neon Managed Auth does not import Supabase password hashes or promise unchanged identity IDs/sessions. Existing users from another auth provider may need to create a Neon account. Do not attempt to migrate or overwrite user credentials.

## Database and tenant security

- `DATABASE_URL` is a server-only pooled Postgres connection string used by narrowly scoped server-side operations and workers.
- `NEON_DATA_API_URL` is the production branch Data API URL. Authenticated application queries use the current Neon Auth JWT.
- The `public` application tables use Row Level Security. Route handlers check organisation membership and role before sensitive operations.
- Server-only rate limiting uses hashed scope keys; raw emails, IP addresses and bearer tokens are not written to the rate-limit table.
- Message persistence and Hindsight queue insertion happen in one database transaction with tenant checks and idempotency protection.
- Worker-only queue operations use a server-side Neon connection and a separate high-entropy worker token. Never expose the database URL, cookie secret, Hindsight key or worker token to browser code.

Do not grant browser clients direct access to private queue, idempotency or rate-limit tables. Do not disable RLS to work around a permissions error.

## AI and memory

Gemini requests run only on the server with `GEMINI_API_KEY`, `GEMINI_MODEL` and optional `GEMINI_FALLBACK_MODEL`. Keep provider keys out of `NEXT_PUBLIC_*` variables and source control.

The synthetic Hindsight demo uses a dedicated fictional fixture bank and is separate from tenant/customer memory. Customer memory retention is disabled unless `HINDSIGHT_ENABLE_TENANT_MEMORY=true`. Do not enable tenant memory until retention notice/consent, access controls and the worker schedule have been reviewed.

The Hindsight worker requires:
- Render secret `MEMORY_WORKER_TOKEN` (at least 32 random bytes).
- GitHub Actions secret `MEMORY_WORKER_TOKEN` with the same value.
- GitHub Actions variable `RECALLIQ_BASE_URL` set to the HTTPS Render origin.
- GitHub Actions variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED=true` (the workflow also checks this flag).

A queued operation is not a completed retention. The worker marks it successful only after the provider confirms retention and the database records completion. Failed work is retried or quarantined.

## Required Render environment

Set these values in the Render service's production environment. Do not put secret values in GitHub source files.

| Variable | Purpose |
|---|---|
| `NEON_AUTH_BASE_URL` | Production branch Neon Managed Auth URL |
| `NEON_AUTH_COOKIE_SECRET` | Random application cookie-signing secret (32+ characters) |
| `DATABASE_URL` | Neon pooled Postgres connection string (server-only) |
| `NEON_DATA_API_URL` | Production branch Neon Data API URL |
| `GEMINI_API_KEY` | Gemini server-side API key |
| `GEMINI_MODEL` | Primary Gemini model |
| `GEMINI_FALLBACK_MODEL` | Optional fallback model |
| `HINDSIGHT_BASE_URL` | Hindsight API origin |
| `HINDSIGHT_API_KEY` | Hindsight server-side key |
| `HINDSIGHT_DEMO_BANK_ID` | Dedicated synthetic demo bank identifier |
| `HINDSIGHT_DEMO_OPERATOR_TOKEN` | High-entropy token for the synthetic demo guard |
| `PREVIEW_ALLOWED_ORIGINS` | Exact static preview origin; never use a wildcard |
| `NEXT_PUBLIC_API_BASE_URL` | Public Render API origin used by the static preview |

Tenant memory and worker processing are opt-in and require the extra worker settings described above.

## Health and failure handling

`GET /api/health` is a Render liveness check. It checks the Neon database connection and reports whether core configuration is present. It deliberately remains HTTP 200 when a downstream dependency is degraded; restarting the entire app because Gemini or Hindsight is temporarily unavailable would create restart loops. The route reports degraded integrations without exposing secret values.

AI and memory provider outages should produce bounded, typed API errors or degrade the optional memory context; they must not expose provider response bodies or credentials. A successful health check alone does not prove sign-in, model generation, Hindsight retain/recall or worker scheduling.

## Release checks

Run the complete project checks from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm verify:config
pnpm verify:backend
pnpm verify:firewall
pnpm verify:source
pnpm verify:interactions
pnpm verify:assets
pnpm verify:accessibility
pnpm verify:css
pnpm test:security-policies
pnpm test:api-validation
pnpm test:idempotency-worker-policy
pnpm test:hindsight-content
pnpm test:hindsight-recall-results
pnpm test:hindsight-recall-policy
pnpm test:hindsight-scheduler
pnpm typecheck:domain
pnpm typecheck
pnpm build
pnpm test:e2e
```

After deployment, verify the real production flow: sign-up, sign-out, sign-in, reload/session restoration, an unauthenticated protected API request, organisation/customer/case creation, interaction persistence, Gemini response validation, synthetic Hindsight status/retain/recall, and the worker using synthetic-only data.

A static build or an HTTP 200 from `/api/health` is not an end-to-end integration test. Never describe the deployment as fully verified while any of these flows remain untested.
