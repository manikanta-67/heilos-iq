# Authentication, request flow and deployment

## Important deployment boundary

`https://manikanta-67.github.io/heilos-iq/` is the static GitHub Pages preview, not the full Next.js server. The Pages build deliberately removes `app/api/` and `proxy.ts` from a temporary build copy. It is useful for the local demonstration workspace, but it cannot execute Supabase Auth handlers, database routes, Gemini requests, or Hindsight workers.

Deploy the repository as a server-capable Next.js application to use the live integrations. The root `next.config.mjs` is the full application configuration; the Pages builder creates a separate temporary configuration for static export.

## Authentication components

| Component | Responsibility |
|---|---|
| `components/cloud-workspace-panel.tsx` | Sign-in/sign-up form, session bootstrap, cloud readiness, organisation and customer selection. Sends same-origin requests to the app API; it does not receive Supabase access or refresh tokens. |
| `components/workspaces/settings.tsx` | Hosts the Integrations panel inside Settings. Other settings and the sample workspace remain browser-local demo state. |
| `proxy.ts` | Adds CSP nonce, request ID and security headers; blocks cross-site/non-JSON API mutations; refreshes SSR Supabase cookies on non-API page requests with `auth.getClaims()`. |
| `lib/supabase/server.ts` | Creates the cookie-bound, publishable-key Supabase client for Route Handlers and server code. Session cookies are written as HttpOnly, SameSite=Lax and Secure in production. |
| `lib/server/auth.ts` | Calls `supabase.auth.getUser()` to validate the current user with Supabase Auth. It does not authorise users from an unverified `getSession()` object. |
| `app/api/auth/sign-in/route.ts` | Validates same-origin JSON, applies an account rate limit, calls `signInWithPassword()`, and lets the SSR client set session cookies. |
| `app/api/auth/sign-up/route.ts` | Validates email/name/password, applies rate limiting, calls `signUp()`; it reports whether email confirmation is required. |
| `app/api/auth/session/route.ts` | Returns a minimal authenticated/not-authenticated status and display identity, never tokens. |
| `app/api/auth/sign-out/route.ts` | Validates same-origin request, rate limits, and calls `signOut({ scope: 'local' })`. |
| `app/api/cloud/status/route.ts` | Requires a verified user and probes the database readiness RPC. |
| `lib/supabase/admin.ts` | Server-only privileged Supabase client for narrowly scoped worker and provider-mapping operations. Never import it into a Client Component. |

## Authentication request flow

1. When the Integrations panel opens, `CloudWorkspacePanel` sends `GET /api/auth/session` with same-origin credentials and cache disabled.
2. The request reaches `proxy.ts`, which applies the request firewall and response security headers. For ordinary page requests, the proxy calls `getClaims()` so refreshed cookies are returned to the browser.
3. The session Route Handler creates the server Supabase client from request cookies. `getAuthenticatedContext()` calls `auth.getUser()`; a valid user produces a minimal identity response. An absent/invalid session returns `authenticated: false`.
4. Sign-in posts email/password to `POST /api/auth/sign-in`. The handler checks the request origin and body, rate-limits the account, and invokes Supabase `signInWithPassword()`. The SSR cookie adapter writes the resulting session cookies. The browser receives the success response, not a bearer token.
5. Sign-up posts to `POST /api/auth/sign-up`. Supabase may require email confirmation. When it returns no session, the UI asks the user to confirm email and then sign in.
6. After sign-in, the panel requests `GET /api/cloud/status` and `GET /api/organizations`. Each protected route independently verifies the user. Membership, role checks and database Row Level Security (RLS) scope data to the user's organisation.
7. Sign-out posts to `POST /api/auth/sign-out`. Supabase clears the current local session and the UI discards tenant selections.

For a protected operation, the application must not trust an organisation or customer ID merely because the browser supplied it. The route verifies the user, organisation membership/role, and related records again on the server.

## Credentials, cookies and tokens

| Setting | Where it is used | Exposure rule |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Public configuration. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | SSR client key | Publishable key only; RLS remains mandatory. Legacy anon-key aliases are supported for compatibility. |
| `SUPABASE_SECRET_KEY` | Privileged server Supabase client | Server-only. Never use a `NEXT_PUBLIC_` name. |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy privileged-key fallback | Server-only and highly privileged; rotate toward a Supabase secret key. |
| `GEMINI_API_KEY` and `GEMINI_MODEL` | Server-side AI generation | Never put the key in client code or browser storage. |
| `HINDSIGHT_API_KEY` and `HINDSIGHT_BASE_URL` | Server-side customer-memory provider | Never expose the provider key to the browser. |
| `MEMORY_WORKER_TOKEN` | Private scheduled worker bearer authentication | At least 32 random bytes; store in the hosting secret store and GitHub Actions Secrets only. |
| `HINDSIGHT_DEMO_OPERATOR_TOKEN` | Separate synthetic demo endpoint | Not the tenant-memory credential or worker token. Keep private; use only for the fixed fictional demo. |

The browser calls the app using `credentials: 'same-origin'`; it does not read or store Supabase tokens in localStorage. The server-side Supabase client reads and writes session cookies. Those cookies are HttpOnly, SameSite=Lax and Secure in production. Do not paste keys or bearer tokens into GitHub, source files, screenshots, browser-visible settings, or chat.

The name derived from Supabase `user_metadata` is for display only. Authorisation comes from the server-verified user, membership/role checks and RLS—not editable display metadata.

## AI assistant and Hindsight flow

There are two distinct assistant experiences in the current interface. `components/recall-assistant.tsx` is the floating assistant: it checks `/api/auth/session`, loads the signed-in user's organisations/customers/cases, and uses the live endpoint only when that cloud context is available. Without a verified session it uses the clearly labelled local demo mode. `CopilotWorkspace` in `components/workspaces/intelligence.tsx` is a separate deterministic sample-data demonstration that calls `getDemoAssistantReply()`; it does not call Gemini. The live assistant requires the full server deployment, not GitHub Pages.

The live assistant endpoint is `POST /api/assistant/chat`. It validates request origin and input, verifies the Supabase user, checks organisation membership, and loads the selected customer, ticket, conversation and non-internal messages under organisation/customer filters. If tenant Hindsight recall is enabled and configured, returned memory candidates are source-checked against real messages for that same organisation and customer. The server then calls Gemini GenerateContent, validates every evidence ID against the server-built evidence map, and records the interaction through `record_recalliq_message`, which is intended to write the message and Hindsight outbox row atomically.

Hindsight is optional and disabled by default. With Hindsight disabled or unavailable, the assistant should use only the verified current-case records; it must not invent historical memories. Retention is not complete when an outbox row is merely queued—the worker marks success only after Hindsight confirms the retain call and the database confirms finalisation.

## Database rollout status

The active `RecallIQ` Supabase project currently has the three baseline migrations only. The application additive migration is still at:

`supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql`

The live database read-only check found the required readiness/message/outbox functions and idempotency/rate-limit tables were not present. Consequently, cloud readiness, assistant message persistence and Hindsight queue processing cannot be considered operational yet.

Do not apply this additive SQL directly to production. First test it on a disposable development branch cloned from the same baseline schema, run `supabase/tests/recalliq_security_smoke.sql`, and run authenticated two-organisation tests for RLS, RPC authorization, idempotency, message/outbox atomicity and worker retry behavior. Production rollout should follow only after the staging checks pass.

## Deploy the full application

1. Import `manikanta-67/heilos-iq` into a Next.js-capable host (for example, Vercel). Use Node.js 22, install with `pnpm install --frozen-lockfile`, and build with `pnpm build`. Do not use the GitHub Pages export script for the production backend.
2. Add the required production environment values from `.env.example` in the host's secret/environment settings. Minimum live assistant configuration includes the public Supabase URL and publishable key, server Supabase URL and secret key, `GEMINI_API_KEY` and `GEMINI_MODEL`. Set the values for the production environment and redeploy.
3. Set the Supabase Auth Site URL to the deployed application origin and add the deployed origin to the allowed redirect URL list. Keep HTTPS enabled.
4. Verify sign-up/sign-in/session/sign-out, `/api/cloud/status`, organisation membership, and customer/case operations from the deployed host.
5. After the database migration has been reviewed and tested on an isolated branch, roll it out to production through the controlled database release process.
6. Only then enable tenant Hindsight with `HINDSIGHT_BASE_URL`, `HINDSIGHT_API_KEY` and `HINDSIGHT_ENABLE_TENANT_MEMORY=true`, after consent/retention requirements are addressed.
7. Configure the scheduled worker only when the migration and provider have passed testing: GitHub Actions variable `RECALLIQ_BASE_URL` (HTTPS origin), GitHub Actions secret `MEMORY_WORKER_TOKEN` (same 32-byte-or-longer value as the app server), and variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED=true`.
8. Keep GitHub Pages as a static demo preview if desired. It is not the live cloud application URL.

## Verification commands

Run these from the repository root after installing dependencies:

```sh
pnpm verify:config
pnpm verify:backend
pnpm verify:security
pnpm typecheck
pnpm build
pnpm test:e2e
```

A successful static check or GitHub Pages deployment does not verify Supabase credentials, a production database migration, a real Gemini request, Hindsight retain/recall or worker scheduling. Verify those integrations separately in the deployed server environment.


## Neon migration branch status (2026-12-20)

The Neon production branch has Neon Managed Auth enabled and its `neondb` database contains the core HEILOS IQ table set plus supporting idempotency, rate-limit and Hindsight outbox tables. The migration SQL is in `neon/migrations/001_heilos_iq_core_schema.sql`.

The current application source has **not** completed its provider cutover: `lib/supabase/server.ts`, `lib/supabase/admin.ts`, `lib/server/auth.ts`, the authentication handlers, rate limiter and business API routes still call Supabase. Keep the Supabase environment variables until every route has been migrated and tested. Do not point production traffic at Neon yet.

A Render blueprint has been added at `render.yaml`, with a minimal health endpoint at `/api/health`. The blueprint is deployment scaffolding only. It does not make the application Neon-compatible by itself, and Render has not been provisioned or deployed from this repository. The Render service must not be switched live until the Neon auth/database cutover and security tests pass.

Neon server configuration names are documented in `.env.example`. Keep `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, Gemini, and Hindsight credentials in the host's secret environment settings only. Never expose them through `NEXT_PUBLIC_*` variables.
