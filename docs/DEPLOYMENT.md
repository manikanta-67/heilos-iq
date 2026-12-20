# Deployment guide

## Prerequisites

- Node.js 22.13 or newer.
- pnpm 12.x (the package pins `pnpm@12.26.0` through `packageManager`).
- Supabase project with the three existing RecallIQ baseline migrations and a disposable test branch.
- Server-side Supabase secret key; browser publishable key only.
- Google Gemini API key and an API-accessible model configured as `GEMINI_API_KEY` and `GEMINI_MODEL` (server-side only).
- Hindsight API key and a scheduled worker only when historical tenant memory is enabled. The live assistant can answer from current-case evidence without Hindsight recall.
- Edge WAF / reverse proxy configured before production exposure; see `cloudflare/README.md`.

## Install and validate

```bash
corepack enable
corepack pnpm install
cp .env.example .env.local
corepack pnpm verify:config
corepack pnpm verify:security
corepack pnpm verify:assets
corepack pnpm verify:css
corepack pnpm typecheck:domain
corepack pnpm typecheck
corepack pnpm build
corepack pnpm test:e2e
```

Do not treat static source checks as a substitute for a successful build, the live Gemini smoke test (`pnpm test:gemini:live`), real authenticated database tests, or a live Hindsight retain/recall round-trip. When Hindsight is disabled or unavailable, the assistant uses only the selected case's verified records; it does not fall back to synthetic demo answers.

## Environment

Fill in `.env.local` from `.env.example`. Do not commit that file. Configure both `SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL` and the server/browser public-key aliases as appropriate. `SUPABASE_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are server-only; the service-role value is retained only as a transition fallback. `GEMINI_API_KEY` and `GEMINI_MODEL` are server-only. `HINDSIGHT_ENABLE_TENANT_MEMORY` stays false until the Hindsight integration, authorization, consent, and retention controls are verified.

Set `TRUST_CF_CONNECTING_IP=true` only after restricting origin ingress to Cloudflare (or a trusted gateway); otherwise the forwarded client IP can be spoofed by a direct origin request. Sign-in/sign-up always use an account-level hashed bucket; an additional network-level bucket is enabled only when this flag is true and the Cloudflare header parses as a real IPv4/IPv6 address.

## Database rollout

The active RecallIQ database is not empty. Never apply the obsolete SQL in `supabase/reference-only/`. Test `supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql` on a branch created from the same three baseline migrations. Review migration output and RLS behavior, verify idempotency and audit triggers, and run cross-tenant tests before production. The package verification process has not applied this migration to the live project.

## Worker scheduler

POST `/api/internal/hindsight-worker` with JSON body `{}` and `Authorization: Bearer <MEMORY_WORKER_TOKEN>`. The route rejects browser calls without the private token.

An opt-in GitHub Actions schedule is included at `.github/workflows/hindsight-worker.yml`. Configure these repository Actions values only after the Hindsight integration and staging database checks pass:

- Actions variable `RECALLIQ_BASE_URL`: the deployed HTTPS origin, without an extra path.
- Actions secret `MEMORY_WORKER_TOKEN`: the same private token configured on the application server (at least 32 bytes).
- Actions variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED`: `true` to enable the five-minute schedule.

The workflow also supports manual dispatch. It processes one queue item per invocation, keeps the token in the Actions secret store, and skips scheduled calls until the explicit opt-in variable is set. A trusted hosting cron can be used instead; never expose the token to the browser.

## GitHub hosting compatibility

GitHub remains the source-control and CI platform for this repository. GitHub Pages is a static-site host and cannot run this application's Next.js server runtime, App Router API handlers, Supabase cookie/session routes, Gemini server calls, or the Hindsight worker endpoint. The repository's default Jekyll Pages workflow renders repository content; a green Jekyll deployment is not a deployment of this application.

Do not set `output: 'export'`, remove `app/api/**`, or add a placeholder root `index.html` as a workaround. Those changes would make a static artifact while disabling or bypassing backend features. To run the complete product, use a persistent Node.js/Next.js hosting runtime (or a server you operate) connected to this GitHub repository. Configure the variables in `.env.example` as server-side environment variables at that runtime. GitHub Actions may build and test the app, but a completed Actions job is not a persistent application server.

## Deployment status

External WAF activation, direct-origin restriction, live database migration, live Hindsight test, full E2E, and production monitoring must be completed in the target hosting accounts. Application source code cannot activate those external controls on its own.
