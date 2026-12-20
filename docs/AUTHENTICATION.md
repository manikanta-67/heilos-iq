# HEILOS IQ authentication and credential flow

This document describes the authentication implementation in the repository as it exists today. It does not claim that external Supabase, Gemini, Hindsight, or hosting credentials have been configured.

## Components

| Component | Responsibility |
|---|---|
| `components/*` | Browser UI. Requests authentication through the same-origin `/api/auth/*` routes; it must not receive server secrets. |
| `app/api/auth/sign-up/route.ts` | Validates sign-up input, applies the auth rate limit, and calls Supabase Auth `signUp`. |
| `app/api/auth/sign-in/route.ts` | Validates email/password, applies the auth rate limit, and calls Supabase Auth `signInWithPassword`. |
| `app/api/auth/session/route.ts` | Returns a minimal authenticated-user view after server-side verification. |
| `app/api/auth/sign-out/route.ts` | Ends the local Supabase session after same-origin validation. |
| `lib/server/auth.ts` | Central identity check. Calls `supabase.auth.getUser()`; it does not authorize from an unverified session object. |
| `lib/supabase/server.ts` | Creates a cookie-bound Supabase SSR client using the public/publishable key. |
| `proxy.ts` | Adds request/security headers, applies basic request firewall checks, and refreshes SSR auth cookies for non-API page requests. |
| `app/api/**/route.ts` | Server endpoints. Sensitive routes must independently call the authenticated-context helper and enforce tenant membership/role checks. |
| `lib/supabase/admin.ts` | Creates a privileged server-only Supabase client for trusted worker operations. Never import it into client components or expose its key. |

## Sign-in request flow

1. The browser submits email and password to same-origin `POST /api/auth/sign-in` as JSON.
2. The route checks the request origin, validates input, and applies the sign-in rate limit.
3. The route creates the cookie-aware Supabase SSR client and calls `signInWithPassword`.
4. Supabase returns the user/session. The SSR cookie adapter writes the session cookies to the response; the browser receives cookies, not a JavaScript-readable API key.
5. The route returns only a minimal user profile (ID, optional email, display name). It does not return the access token or refresh token in JSON.
6. Later requests send the session cookies automatically. `getAuthenticatedContext()` calls `auth.getUser()` so Supabase validates the identity before the route uses it.
7. Protected data routes additionally check organisation membership and role and rely on database RLS. Authentication alone is not tenant authorization.

## Sign-up, session and sign-out

- Sign-up uses `POST /api/auth/sign-up`, validates a longer password, and may return `confirmationRequired: true` when the Supabase project requires email confirmation.
- Session status uses `GET /api/auth/session`; it returns only a minimal user object or an unauthenticated result.
- Sign-out uses `POST /api/auth/sign-out` and Supabase local-scope sign-out. The route is same-origin checked and rate limited for authenticated users.

## Credential and token handling

| Credential/token | Where it belongs | Browser exposure |
|---|---|---|
| Supabase URL | Server environment; the public URL alias is also used by browser-safe configuration | URL is not a secret |
| Supabase publishable/anon key | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or supported anon alias | Public by design; RLS must protect all data |
| Supabase secret/service-role key | `SUPABASE_SECRET_KEY` (preferred) or legacy `SUPABASE_SERVICE_ROLE_KEY` | Server only; bypasses normal RLS protections |
| Gemini API key | `GEMINI_API_KEY` | Server only; Gemini calls are made by server code |
| Hindsight API key | `HINDSIGHT_API_KEY` | Server only; only needed for enabled memory integration |
| Worker bearer token | `MEMORY_WORKER_TOKEN` | Server/scheduler secret only; never in frontend code |
| Supabase user access/refresh tokens | Supabase SSR cookie adapter | Session is managed through cookies by the server/browser SSR integration; do not copy tokens into app localStorage or JSON responses. Cookie flags follow the installed Supabase SSR defaults unless explicitly overridden. |

Never commit `.env.local`, paste real credentials into issues/PRs, add secrets to `NEXT_PUBLIC_*`, or put provider keys in client components. The tracked `.env.example` must contain placeholders only. If a real key was ever committed or shared, revoke/rotate it at its provider before continuing.

## Protected assistant request flow

For `POST /api/assistant/chat`, the route validates same-origin JSON and request shape, verifies the Supabase user with `getAuthenticatedContext()`, rate limits the user, checks the user's organisation role, and scopes customer/ticket/conversation/message reads to the same organisation and customer. Optional Hindsight recall is best-effort and each recalled source is checked against a real non-internal message in that tenant. Gemini is called server-side; returned evidence IDs are checked against the server-built evidence map before the response is returned. The authenticated interaction is persisted through the existing database RPC/outbox path.

## Deployment and the repository's 404

This is a Next.js App Router application: the homepage is `app/page.tsx`, and API endpoints are under `app/api/**/route.ts`. It is not a static HTML site and does not have a root `index.html`.

The repository's latest observed GitHub Pages run used the default **Build with Jekyll** action. That action successfully built and deployed a Jekyll site from the repository source; it did not run `pnpm install`, `next build`, or deploy the Next.js server application. A successful Jekyll Pages run therefore does not prove that HEILOS IQ was built or deployed. Adding an `index.html` would mask the hosting mismatch and would not make the server API routes, Supabase cookie handling, or Gemini server calls work.

Deploy this project to a Next.js-capable host (for example, Vercel or a Node.js server) using the repository root as the project root and the normal Next.js build/start lifecycle. Do not use GitHub Pages/Jekyll for this application. Configure all required environment variables in the host's server-side environment. Configure only the Supabase URL and publishable/anon key for browser-safe use; keep Supabase secret/service-role, Gemini, Hindsight, and worker credentials server-only.

## Current release gates

Repository documentation and static checks are not proof of a production deployment. Before calling the release ready, independently pass:

- pinned pnpm dependency installation with a valid lockfile;
- `pnpm typecheck` and `pnpm build`;
- Playwright E2E tests;
- live Supabase Auth and tenant/RLS acceptance tests against the intended schema;
- one live Gemini smoke test using a private server environment key;
- Hindsight retain/recall and worker tests only if tenant memory is enabled;
- host deployment and direct URL checks for both `/` and required `/api/*` routes.

The repository now stores pnpm's bootstrap metadata and the application dependency graph as two YAML documents in `pnpm-lock.yaml`. The CI workflow uses `pnpm install --frozen-lockfile`; the latest verified run passed this dependency-install step. Typecheck, production build, and browser end-to-end results must still be read from the current GitHub Actions run before release.
