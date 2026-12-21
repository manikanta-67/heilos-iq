# Authentication, request flow and deployment

## Hosting boundary

`https://manikanta-67.github.io/heilos-iq/` is the static GitHub Pages preview. It does not run the Next.js API routes, server secrets, Neon Auth proxy, Gemini calls or Hindsight worker. The complete application is hosted as a Next.js server at `https://heilos-iq-3cdq.onrender.com/`.

## Authentication and data components

| Component | Responsibility |
|---|---|
| `components/cloud-workspace-panel.tsx` | Sign-up/sign-in form, session bootstrap, cloud readiness and tenant workspace UI. It calls same-origin API routes and does not store bearer tokens. |
| `lib/auth/server.ts` | Creates the Managed Neon Auth server client and validates the signed session cookies. |
| `app/api/auth/[...path]/route.ts` | Proxies the remaining Managed Better Auth API operations and callbacks. |
| `app/api/auth/sign-in/route.ts` | Validates same-origin JSON, rate-limits the account/network and signs in with Neon Auth. |
| `app/api/auth/sign-up/route.ts` | Validates input, rate-limits and creates a Neon Auth account. |
| `app/api/auth/session/route.ts` | Returns minimal signed-in status and display identity, never session tokens. |
| `app/api/auth/sign-out/route.ts` | Closes the current Neon Auth session. |
| `lib/server/auth.ts` | Calls Neon Auth `getSession()` and checks that an authenticated user ID is present before protected routes continue. |
| `lib/supabase/server.ts` | Legacy file path retained as a compatibility façade. It creates the Neon Supabase-compatible client from `@neon/neon-js/supabase`, passes the incoming HttpOnly cookie to Neon Auth and points queries at the Neon Data API. |
| `lib/server/neon-admin.ts` | Server-only allowlisted database-owner access for internal queue, rate-limit and memory-bank operations. It is never imported by Client Components. |
| `proxy.ts` | Adds CSP nonce, request ID and security headers; blocks oversized, cross-site and non-JSON API mutations. It does not contain a Supabase session adapter. |

## Authentication request flow

1. The cloud workspace sends `GET /api/auth/session` using same-origin credentials and no-store caching.
2. The request firewall in `proxy.ts` adds a CSP nonce and request ID and applies security headers.
3. The session route calls `getAuthenticatedContext()`. The helper asks Managed Neon Auth to validate/refresh the signed HttpOnly session and returns only the user identity needed by the API.
4. Sign-in sends email/password to `POST /api/auth/sign-in`. The route validates origin and input, applies account/network rate limits and calls Managed Neon Auth. The server SDK writes the session cookies; the browser never receives a database connection string or a server-side database-owner credential.
5. Sign-up calls Neon Auth with email, password and display name. Email verification behavior follows the Neon branch's Auth settings.
6. After sign-in, the workspace requests cloud status and tenant data. The data client forwards the incoming session cookie to Neon Auth, obtains the user's verified identity and uses the corresponding JWT for Neon Data API calls.
7. Neon RLS policies and application membership/role checks scope data to the caller's organisation. An organisation/customer identifier supplied by the browser is never treated as proof of access.
8. Sign-out calls Neon Auth and clears the signed session cookies.

## Credentials, cookies and tokens

| Setting | Purpose | Exposure |
|---|---|---|
| `NEON_AUTH_BASE_URL` | Managed Neon Auth endpoint for the same branch as the app database | Server configuration only |
| `NEON_DATA_API_URL` | Neon Data API endpoint for the same database branch | Server configuration only |
| `NEON_AUTH_COOKIE_SECRET` | HMAC secret for the signed server session-data cookie; at least 32 bytes | Server secret; never public |
| `DATABASE_URL` | Neon PostgreSQL connection for trusted server maintenance/worker functions | Server secret; never public |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server-side assistant generation | Server secret/configuration |
| `HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL` | Optional server-side customer-memory provider | Server secret/configuration |
| `MEMORY_WORKER_TOKEN` | Private scheduled worker authentication | Server secret; at least 32 random bytes |
| `HINDSIGHT_DEMO_OPERATOR_TOKEN` | Separate guard for the synthetic demo endpoint | Server secret |

The browser uses same-origin fetches and HttpOnly session cookies; application code must not put JWTs in localStorage or expose the database URL. Neon Auth's server SDK manages the signed session cookies and refresh. The Neon Data API verifies the JWT and enforces RLS. The server-only admin adapter uses an allowlist of tables and functions and a direct server database connection; user-facing queries do not use this privileged connection.

## AI assistant and Hindsight

The floating assistant calls `POST /api/assistant/chat`. The route checks the signed-in user, organisation membership and selected customer/ticket/message relationships before building evidence for Gemini. Hindsight recall/retention is optional and remains disabled unless `HINDSIGHT_ENABLE_TENANT_MEMORY=true` and its server credentials/worker are configured. When Hindsight is disabled or unavailable, the assistant must use only the verified current-case evidence and must not invent historical memories.

The Hindsight outbox worker reads only its allowlisted private records through `lib/server/neon-admin.ts`. Retention is considered complete only after the provider confirms the retain request and the database confirms atomic finalisation.

## Health endpoints

- `GET /api/health` is a liveness endpoint for Render. It confirms the Next.js process is responding and reports whether required Neon settings are present. It deliberately does not fail merely because Neon is temporarily unavailable.
- `GET /api/health/ready` is a dependency-readiness endpoint. It verifies the Neon configuration and executes a minimal database query. It returns HTTP 503 when database configuration or connectivity is unavailable.

Do not make Render's liveness check depend on every optional external provider; that can cause needless restarts during a provider outage.

## Deployment checklist

1. Use Node.js 22.13+ and pnpm 12.26.0.
2. Run `pnpm install --frozen-lockfile` and `pnpm check:frontend`.
3. Deploy the full Next.js app (not the GitHub Pages static export) to Render.
4. Set `NEON_AUTH_BASE_URL`, `NEON_DATA_API_URL`, `NEON_AUTH_COOKIE_SECRET` (32+ bytes) and `DATABASE_URL` for the same Neon branch. Configure Gemini/Hindsight secrets only when those integrations are enabled.
5. Confirm `/api/health` returns HTTP 200 and `/api/health/ready` confirms database connectivity.
6. Test signup, sign-in, sign-out, reload/session restoration, protected routes, organisation isolation, customer/case flows, message persistence, and assistant responses before accepting the release.

The Render service currently uses the Free plan. Free services can sleep after inactivity; a service that must stay continuously available needs an always-on paid hosting plan. No deployment can guarantee that no error will ever occur, so keep health monitoring, logs and a rollback path available.

## Migration safety

The Neon application migration was first applied to a preview branch. The production Neon branch was left unchanged during development. Move schema changes to production only after the preview branch, application checks and end-to-end flows pass. Keep the older Supabase SQL under `supabase/pending-migrations/` as historical source; do not apply it to Neon unmodified.
