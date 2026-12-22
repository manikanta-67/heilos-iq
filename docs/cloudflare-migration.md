# HEILOS IQ — Cloudflare Workers migration

This branch is an isolated hosting migration. It does not change the live Render service or the `neon-auth-migration` branch.

## What this changes

- Runs the existing Next.js 16 App Router application using the Cloudflare OpenNext adapter.
- Keeps the Next.js API routes, server rendering, and existing Neon/Gemini/Hindsight integration code in the app.
- Uses Web Crypto in `middleware.ts` so the request middleware does not import Node.js crypto APIs.
- Builds and validates on GitHub Actions. It deploys only when both Cloudflare credentials are added.

## One-time deployment credentials

In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

- `CLOUDFLARE_API_TOKEN` — a Cloudflare API token with permission to deploy Workers.
- `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID.

Do not paste either value into chat, source files, issues, or commit history.

Then run the **Deploy HEILOS IQ to Cloudflare Workers** workflow from the `cloudflare-migration` branch, or push a new commit to that branch.

## Application environment values

After the first successful deployment, open **Cloudflare Dashboard → Workers & Pages → heilos-iq → Settings → Variables and Secrets**.

The build deliberately sets `NEXT_PUBLIC_API_BASE_URL` to an empty string. This makes the browser call the same-origin `/api/*` routes on Cloudflare instead of sending assistant requests back to the sleeping Render service. Do not set this variable to the old Render URL.

### Important: current authentication provider

The current application code still uses **Supabase Auth** in `lib/server/auth.ts` and `lib/supabase/server.ts`. The presence of `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET` in Render does not mean Neon Auth is wired into the sign-in routes. This hosting migration keeps the existing authentication code intact; it does not silently replace user identities or sessions.

To keep current sign-in working, re-enter the existing Supabase project settings below. Keep the Supabase project active until an actual Neon Auth migration is implemented and tested. A Supabase-to-Neon Auth migration is a separate identity change; Neon documents that password hashes do not transfer and existing sessions/user IDs cannot be assumed to remain unchanged.

- `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) — ordinary variable.
- `SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — ordinary variable.
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` — encrypted secret when admin-only Supabase operations are enabled.

Keep the following as **encrypted secrets**:

- `DATABASE_URL`
- `GEMINI_API_KEY`
- `HINDSIGHT_API_KEY`
- `HINDSIGHT_DEMO_OPERATOR_TOKEN`
- `MEMORY_WORKER_TOKEN` (only if the internal memory worker route is enabled)
- `NEON_AUTH_COOKIE_SECRET` (not currently used by the Supabase-backed auth routes; keep only for a later Neon Auth cutover)

Add these as ordinary variables (not secrets), using the current values from the relevant provider dashboards:

- `NEON_AUTH_BASE_URL`
- `NEON_DATA_API_URL`
- `GEMINI_MODEL`
- `GEMINI_FALLBACK_MODEL`
- `HINDSIGHT_BASE_URL`
- `HINDSIGHT_DEMO_BANK_ID`
- `HINDSIGHT_ENABLE_TENANT_MEMORY`
- `NEXT_PUBLIC_NEON_AUTH_URL` (public value; only add when the Neon Auth client is actually wired)
- `PREVIEW_ALLOWED_ORIGINS`
- `TRUST_CF_CONNECTING_IP`
- `HINDSIGHT_ALLOWED_HOSTS`

Do not put API keys in `NEXT_PUBLIC_*` variables. Those names are intended for browser-visible values only. If a public URL is required at build time, set it as a GitHub Actions repository variable as well as the matching Cloudflare Worker variable, then rebuild.

The existing Render environment key names were inspected; secret values were not read or copied. The additional Supabase key names come from the repository's environment template. Retrieve values from the original provider dashboards and enter them directly in Cloudflare. Do not paste secrets into chat, source files, or GitHub variables. Do not rotate an auth cookie secret unless you are prepared for existing sessions to be invalidated.

## Free-plan limits

Cloudflare Workers Free has no Render-style idle sleep, but it currently limits each Worker invocation to 10 ms CPU and 100,000 requests per day. The app must be tested against those limits. If the app exceeds the CPU limit, Workers Paid starts at US$5/month and provides a much higher CPU allowance; do not enable a paid plan without the account holder's approval.

## Cutover

Keep Render running until the Cloudflare build is green, the Cloudflare URL responds successfully, health checks pass, and authentication plus API integrations are tested. Only then should the public link be changed. Do not delete the Render service during migration.
