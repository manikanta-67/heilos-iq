# HEILOS IQ deployment guide

## Runtime

- Node.js 22.13 or newer.
- pnpm 12.26.0 (pinned in `package.json`).
- A server-capable Next.js host for the complete application. GitHub Pages is a static preview only.
- A Neon project with Managed Auth, Neon Data API and the RecallIQ schema/RLS/functions enabled on the same database branch.
- Gemini key/model only when live assistant responses are enabled.
- Hindsight key and a private scheduled worker token only when tenant memory is deliberately enabled.

## Install and validate

```bash
corepack enable
corepack pnpm install --frozen-lockfile
cp .env.example .env.local
corepack pnpm verify:neon
corepack pnpm verify:config
corepack pnpm verify:backend
corepack pnpm verify:security
corepack pnpm typecheck:domain
corepack pnpm typecheck
corepack pnpm build
corepack pnpm test:e2e
```

The full release quality gate is `pnpm check:frontend`. A passing local/source suite is not a substitute for live signup/sign-in, protected-route, tenant-isolation, assistant or Hindsight integration tests.

## Required server environment

- `NEON_AUTH_BASE_URL`: Auth URL for the database branch used by the application.
- `NEON_DATA_API_URL`: Data API URL for that same database branch.
- `NEON_AUTH_COOKIE_SECRET`: random server-only secret, minimum 32 bytes.
- `DATABASE_URL`: server-only Neon connection string for that same branch; prefer the pooled connection string for application traffic.
- `GEMINI_API_KEY` and `GEMINI_MODEL`: optional live assistant provider configuration.
- `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY`: optional tenant-memory provider settings.
- `MEMORY_WORKER_TOKEN`: only when the scheduled Hindsight worker is enabled; use at least 32 random bytes.
- `PREVIEW_ALLOWED_ORIGINS`: exact trusted preview origins, not a wildcard.

Do not commit `.env.local` or place any secret in a `NEXT_PUBLIC_*` variable. The Neon Auth and Data API URLs are not passwords, but they should still be configured server-side unless a client use case is explicitly required.

## Render deployment

Build command:

```bash
corepack enable && corepack prepare pnpm@12.26.0 --activate && pnpm install --frozen-lockfile && pnpm build
```

Start command:

```bash
./node_modules/.bin/next start -H 0.0.0.0 -p $PORT
```

Keep `/api/health` as the Render liveness check. Use `/api/health/ready` for database readiness checks and manual troubleshooting; it returns HTTP 503 when Neon connectivity/configuration is not ready.

The Render Free plan may sleep after inactivity. Use an always-on paid plan only when continuous uptime is required and the hosting cost is acceptable.

## Production rollout

Test the schema and application against the Neon preview branch first. Verify sign-up, sign-in, sign-out, session restoration, all cloud API routes, RLS tenant isolation, rate limiting, idempotency and worker retry/finalization behavior. Then plan the production database migration and use a tested rollback path. Do not apply the historical Supabase SQL to Neon without its Neon-specific role and identity adaptations.
