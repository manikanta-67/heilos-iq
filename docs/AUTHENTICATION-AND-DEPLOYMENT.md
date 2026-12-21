# Authentication, request flow and deployment

## Hosting boundary

`https://manikanta-67.github.io/heilos-iq/` is the static GitHub Pages preview. It does not run Next.js API routes, server secrets, Neon Auth proxy, Gemini calls or the Hindsight worker. The complete application runs as a Next.js server at `https://heilos-iq-3cdq.onrender.com/`.

## Authentication and data components

| Component | Responsibility |
|---|---|
| `components/cloud-workspace-panel.tsx` | Sign-up/sign-in form, session bootstrap, cloud readiness and tenant workspace UI. It calls same-origin API routes and does not store bearer tokens. |
| `lib/auth/server.ts` | Creates Managed Neon Auth server client and validates signed session cookies. |
| `app/api/auth/[...path]/route.ts` | Proxies Managed Better Auth API operations and callbacks. |
| `app/api/auth/sign-in/route.ts` | Validates same-origin JSON, applies account/network rate limits and signs in with Neon Auth. It uses the verified user returned by Neon Auth rather than re-reading stale request cookies in the same handler. |
| `app/api/auth/sign-up/route.ts` | Validates input, rate-limits and creates a Neon Auth account. |
| `app/api/auth/session/route.ts` | Returns minimal signed-in status and display identity, never session tokens. |
| `app/api/auth/sign-out/route.ts` | Closes the current Neon Auth session. |
| `lib/server/auth.ts` | Calls Neon Auth `getSession()` and checks the signed-in user ID before protected routes continue. |
| `lib/supabase/server.ts` | Legacy path retained as a compatibility façade. It creates the Neon Supabase-compatible client from `@neon/neon-js/supabase`, forwards the incoming HttpOnly cookie to Neon Auth and points queries at Neon Data API. |
| `lib/server/neon-admin.ts` | Server-only, allowlisted database-owner access for internal queue, rate-limit and memory-bank operations. Never import it into Client Components. |
| `proxy.ts` | Adds CSP nonce, request ID and security headers; blocks oversized, cross-site and non-JSON API mutations. Protected API handlers independently validate Neon sessions. |

## Authentication request flow

1. The cloud workspace sends `GET /api/auth/session` using same-origin credentials and no-store caching.
2. `proxy.ts` adds a CSP nonce and request ID and applies security headers.
3. The session route calls `getAuthenticatedContext()`. Managed Neon Auth validates/refreshes the signed HttpOnly session and returns the user identity needed by the API.
4. Sign-in sends email/password to `POST /api/auth/sign-in`. The route validates origin/input, applies account/network rate limits and calls Managed Neon Auth. The authenticated identity returned by Neon Auth is used for the immediate response; the browser stores the HttpOnly cookie from the response and uses it on subsequent requests.
5. Sign-up creates an account with Neon Auth. Email verification behavior follows the branch's Neon Auth settings.
6. The workspace then requests cloud status and tenant data. The data client forwards the session cookie to Neon Auth and uses the corresponding JWT for Neon Data API requests.
7. Neon RLS policies and application membership/role checks scope data to the caller's organisation. Browser-supplied organisation/customer IDs are never treated as proof of access.
8. Sign-out calls Neon Auth and clears the signed session.

## Credentials, cookies and tokens

| Setting | Purpose | Exposure |
|---|---|---|
| `NEON_AUTH_BASE_URL` | Managed Neon Auth endpoint for the selected branch | Server configuration |
| `NEON_DATA_API_URL` | Neon Data API endpoint for the same branch | Server configuration |
| `NEON_AUTH_COOKIE_SECRET` | HMAC secret for the signed server session-data cookie; at least 32 bytes | Server secret; never public |
| `DATABASE_URL` | Neon PostgreSQL connection for trusted maintenance/worker functions | Server secret; never public |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server-side assistant generation | Server secret/configuration |
| `HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL` | Optional server-side customer-memory provider | Server secret/configuration |
| `MEMORY_WORKER_TOKEN` | Private scheduled worker authentication | Server secret; at least 32 random bytes |
| `HINDSIGHT_DEMO_OPERATOR_TOKEN` | Separate guard for the synthetic demo endpoint | Server secret |

The browser uses same-origin fetches and HttpOnly session cookies. It must not put JWTs in localStorage or expose the database URL. Neon Auth manages the signed session cookies; Neon Data API verifies JWTs and enforces RLS. The server-only admin adapter uses a narrow allowlist for internal maintenance calls. User-facing reads/writes use the authenticated Neon Data API, not the privileged database connection.

## AI assistant and Hindsight

The floating assistant calls `POST /api/assistant/chat`. The route verifies the signed-in user, organisation membership, and selected customer/ticket/message relationships before building evidence for Gemini. Hindsight recall/retention is optional and remains disabled unless `HINDSIGHT_ENABLE_TENANT_MEMORY=true` and the required server credentials/worker are configured. With Hindsight disabled or unavailable, the assistant must use only verified current-case evidence and must not invent historical memories.

The Hindsight worker uses the server-only database adapter to read allowlisted source records and claim/finalise outbox work. Retention is complete only after the provider confirms the retain request and the database confirms finalisation. A scheduled worker is not configured in the current Render service.

## Health endpoints

- `GET /api/health` is Render's liveness endpoint. It confirms the Next.js process responds and reports whether Neon settings are present. It deliberately does not fail simply because Neon is temporarily unavailable.
- `GET /api/health/ready` checks Neon configuration and performs a minimal database query. It returns HTTP 503 if the Neon connection is unavailable.

Do not make liveness depend on optional providers; that causes needless restarts during a provider outage.

## Database migration status

The Neon-specific application/schema migration has been applied to the preview branch and the production branch. Production was snapshotted before migration. The production database readiness function reports all 15 required application tables, RLS and required functions ready. The production and tested preview public schemas now have matching column fingerprints and RLS policy sets. Production data tables and Neon Auth users were empty when checked before migration.

The historical Supabase SQL in `supabase/pending-migrations/` has not been run directly on Neon. Its adapted Neon version is stored under `neon/migrations/`.

## Deployment checklist

1. Use Node.js 22.13+ and pnpm 12.26.0.
2. Run `pnpm install --frozen-lockfile` and `pnpm check:frontend`.
3. Deploy the full Next.js app, not the GitHub Pages static export.
4. Set `NEON_AUTH_BASE_URL`, `NEON_DATA_API_URL`, `NEON_AUTH_COOKIE_SECRET` (32+ bytes) and `DATABASE_URL` for the same production Neon branch. Configure Gemini/Hindsight secrets only when those integrations are enabled.
5. Confirm `/api/health` returns HTTP 200 and `/api/health/ready` confirms database connectivity.
6. Test sign-up, sign-in, sign-out, reload/session restoration, protected routes, organisation isolation, customer/case flows, message persistence and assistant responses before accepting the release.

The Render service currently uses the Free plan. Free services can sleep after inactivity; continuous availability requires an always-on plan. No deployment can guarantee that no future error will ever occur. Keep health monitoring, logs and a rollback path available.
