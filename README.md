# HEILOSIQ (HEILOS RecallIQ)

> **[Open the HEILOS IQ website](https://manikanta-67.github.io/heilos-iq/)**  
> This is the static GitHub Pages preview. The dashboard's local demo interface is available there; live Neon Auth, database APIs, Gemini and Hindsight run on the separate Next.js server at https://heilos-iq-3cdq.onrender.com/.

> **Authentication and live deployment:** see [docs/AUTHENTICATION-AND-DEPLOYMENT.md](docs/AUTHENTICATION-AND-DEPLOYMENT.md) for the components, request flow, cookie/token handling, Neon deployment, database migration gate, and Hindsight worker setup.

**Product:** Evidence-backed customer continuity workspace  
**Source archive label:** HEILOS RecallIQ 2.0 Alpha 9  
**Internal package version:** `2.0.0-alpha.20`  
**Frontend:** Existing dashboard, branding, workspace components and visual design retained  
**Release posture:** Neon migration and database schema work are staged on the `neon-repair` branch. Do not treat the existing Render deployment as the completed Neon release until the branch passes CI and live acceptance tests.

HEILOSIQ is a customer-support continuity workspace for evidence-backed customer context, support workflows and operational intelligence. The existing Next.js application and design use the RecallIQ database model (`organisations`, `organisation_members`, `customers`, `conversations`, `tickets`, `messages`, `customer_memory_banks`, `memory_operations` and `audit_events`) rather than creating a parallel schema.

## Technologies and integrations

- Next.js 16, React 19 and TypeScript for the web application and server routes.
- Tailwind CSS 4 and existing React components for the interface.
- Neon Managed Auth and Neon Postgres/Data API for authentication and application data.
- Google Gemini GenerateContent for server-side assistant responses.
- Optional Hindsight customer-memory recall and retention; disabled by default and dependent on external service configuration and database setup.

## Hindsight reference

[Hindsight](https://github.com/vectorize-io/hindsight) is an open-source memory system referenced as a memory-layer technology for HEILOSIQ. This project includes optional server-side connector and worker code, but the live Hindsight path is not enabled by default and is not certified as operational without the external credentials, schema rollout and scheduler described below.

## What was repaired

- Replaced the OpenAI Responses provider with the native Google Gemini GenerateContent API. The existing `createGroundedResponse()` interface, evidence validation, chat route and frontend request contract remain unchanged. No Gemini SDK/package installation is required.

- The assistant now checks the Managed Neon Auth session when opened. Signed-in users can select an organisation, customer and support case and send messages through `POST /api/assistant/chat`.
- The server API re-verifies the user and organisation role and loads only the selected customer's ticket/conversation and case messages. Customer-level Hindsight recall is an optional enhancement when tenant memory is enabled.
- Hindsight results are accepted only when their source context resolves to a real, non-internal `messages` row in the same organisation and customer. If Hindsight is disabled or unavailable, the assistant continues using only the authorised current-case evidence; it does not invent historical context.
- Google Gemini is called server-side through `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, using `GEMINI_API_KEY` and `GEMINI_MODEL`. The request is stateless and uses Gemini structured JSON output through `responseMimeType` and `responseJsonSchema`.
- The assistant validates every returned evidence ID against the server-built evidence map before displaying it.
- After evidence validation, the authenticated interaction is recorded through the existing `record_recalliq_message` RPC, which writes the message and Hindsight outbox entry atomically. The assistant shows a confirmation that case history was saved and retention is queued.
- Live-mode errors stay errors. The client does not silently substitute local deterministic demo replies when a live request fails.
- The original local demo experience remains available when no authenticated Neon session is present, and as an explicit preview choice when the cloud session cannot be verified.
- Attachments remain preview-only in the local demo. They are intentionally disabled in live mode because a secure upload/document extraction pipeline is not part of this package.
- Neon Auth, Neon Data API and server-side PostgreSQL connection settings are configured separately. Database and provider secrets remain server-only.
- `.env.example`, PowerShell setup steps, a live Gemini smoke-test script and backend verification checks have been updated.

## Assistant data flow

`User question → Neon Auth session verification → organisation membership check → selected customer/ticket/conversation reads → Hindsight customer-bank recall → source verification → Gemini GenerateContent API → evidence-ID validation → record_recalliq_message RPC → assistant UI`

The question is persisted as an authenticated agent interaction in `messages` and queued for Hindsight retention. The generated AI answer and its evidence labels are retained in the browser's bounded local chat history; the AI answer is not inserted as a second database message. The worker retains the queued source interaction only after a provider-confirmed Hindsight response. The API response includes `memoryRecallStatus` (`available`, `disabled`, `not_configured`, or `unavailable`) so clients can distinguish current-case-only answers from answers that also used verified historical memories.

## Requirements

- Node.js `22.13+` (the package was authored against Node.js 22.16+).
- Corepack and pnpm `12.26.0` (pinned in `package.json`).
- A Neon project with Managed Auth, Data API, the RecallIQ schema, tenant RLS policies and application RPCs on a non-production preview branch.
- Gemini API key and a model enabled for that Gemini project.
- Hindsight API key and a scheduled worker only when historical customer-memory recall/retention is being enabled. Hindsight tenant memory is disabled by default; current-case Gemini chat does not require historical recall to be active.

## Windows PowerShell setup

Open PowerShell in the extracted project folder:

```powershell
node --version
corepack enable
corepack prepare pnpm@12.26.0 --activate
Copy-Item .env.example .env.local
notepad .env.local
```

Fill `.env.local` with your own values. The cloud application requires `NEON_AUTH_BASE_URL`, `NEON_DATA_API_URL`, `NEON_AUTH_COOKIE_SECRET` (32+ bytes), and `DATABASE_URL` for the same Neon branch. The live assistant also requires `GEMINI_API_KEY` and `GEMINI_MODEL`. Historical customer-memory recall additionally requires `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY`. Hindsight tenant memory is disabled by default; the assistant can still answer from the selected case's verified records while historical recall is unavailable. Enable `HINDSIGHT_ENABLE_TENANT_MEMORY=true` and configure `MEMORY_WORKER_TOKEN` only after the consent, retention, staging-schema, and tenant-isolation safeguards below have been completed.

Then install and run the app:

```powershell
pnpm install
pnpm check:local
pnpm typecheck
pnpm build
pnpm dev
```

Open `http://localhost:3000`. In **Settings → Integrations**, create/sign into a Neon Auth account and confirm the cloud readiness status. The assistant then detects the session and offers organisation, customer and case selectors.

The `check:local`, `typecheck`, and `build` commands are separate gates. Passing static checks does not mean the production build or live services have passed.

## macOS and Linux setup

From the project root, install the pinned package manager, copy the safe environment template, and install dependencies:

```sh
corepack enable
corepack prepare pnpm@12.26.0 --activate
cp .env.example .env.local
pnpm install
```

Add your own values to `.env.local` as described below, then start the application:

```sh
pnpm dev
```

Open `http://localhost:3000`. The local demo experience is available without a signed-in Neon session. Live assistant and cloud features require the relevant server-side credentials and configured Neon branch. For checks, run `pnpm check:local`, `pnpm typecheck`, and `pnpm build` separately.

## Project structure

- `app/` — Next.js pages, layout, styles and API routes.
- `components/` — dashboard, assistant and workspace UI.
- `lib/` — domain logic, provider clients, Neon data/auth helpers and server policies.
- `public/` and `styles/` — branded assets and application styles.
- `docs/` — architecture, API, deployment and integration notes.
- `scripts/` and `e2e/` — local verification scripts and browser tests.
- `neon/` — Neon-specific schema and tenant-security migrations. The `supabase/` folder contains historical source migrations/tests retained for reference.

## Environment variables and secret handling

Copy `.env.example` to `.env.local`; never edit `.env.example` with real credentials.

| Variable | Purpose | Browser-safe? |
|---|---|---|
| `GEMINI_API_KEY` | Gemini API credential | No |
| `GEMINI_MODEL` | Model name enabled for your API project | No — configure it only in the server environment |
| `NEON_AUTH_BASE_URL` | Managed Neon Auth endpoint for the selected database branch | Server-side configuration |
| `NEON_DATA_API_URL` | Neon Data API endpoint for that same branch | Server-side configuration |
| `NEON_AUTH_COOKIE_SECRET` | HMAC key for signed server session cookies (32+ bytes) | No |
| `DATABASE_URL` | Neon PostgreSQL connection for allowlisted server maintenance tasks | No |
| `HINDSIGHT_API_KEY` | Hindsight API credential | No |
| `HINDSIGHT_BASE_URL` | Hindsight service base URL | Server-side only in this app |
| `HINDSIGHT_ENABLE_TENANT_MEMORY` | Explicitly enables customer-bank recall and worker retention | No |
| `MEMORY_WORKER_TOKEN` | Private bearer token for the scheduled worker | No |
| `HINDSIGHT_DEMO_OPERATOR_TOKEN` | Separate token for synthetic demo endpoints | No |

Never put Neon database URLs, the Neon Auth cookie secret, Gemini/Hindsight keys or worker tokens in any `NEXT_PUBLIC_` variable, browser code, screenshots, chat messages or GitHub. `.env.local` is ignored by Git. Do not paste credentials into support requests. `.env.local` is ignored by Git. Do not paste credentials into support requests.

Generate a worker token locally in PowerShell with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use the output only in your private `.env.local` and scheduler secret store. Do not share it.

## Gemini live smoke test

After adding `GEMINI_API_KEY` and `GEMINI_MODEL` to `.env.local`, run this explicit one-request provider test:

```powershell
pnpm test:gemini:live
```

The command makes one actual Gemini GenerateContent API request (which may incur usage charges), checks structured output, and reports only the result/model name. It never prints the API key or raw provider response. An `GEMINI_API_KEY` being present in the environment is only a configuration check; this live smoke test is the actual credential/model test.

## Neon schema safety — read before deployment

The Neon-specific schema work is applied only to the non-production preview branch `preview/neon-auth-migration`. The production Neon branch has not been modified. Reproducible migrations are stored at:

- `neon/migrations/001_heilos_iq_core_schema.sql`
- `neon/migrations/003_tenant_rls_policies.sql`
- `neon/migrations/004_neon_recalliq_application_security.sql`

The preview branch has 15 application tables with row-level security enabled, tenant policies, and the application RPCs needed for readiness, rate limiting, idempotency, message recording and Hindsight outbox work. The database readiness function reports the schema, policies and required functions as ready. This does not replace real two-user/two-tenant acceptance tests.

The older file in `supabase/pending-migrations/` is retained as the historical source. Do not apply it unmodified to Neon. Production schema rollout must wait until the application branch passes the full CI and live acceptance checks.

## Hindsight setup and worker scheduling

1. Verify the Neon preview schema and authenticated two-tenant isolation tests first.
2. Set `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY` on the server.
3. Generate at least 32 random bytes for `MEMORY_WORKER_TOKEN`.
4. Review customer consent, data processing, retention and deletion obligations before setting `HINDSIGHT_ENABLE_TENANT_MEMORY=true`.
5. To use the included GitHub Actions scheduler, add the repository Actions variable `RECALLIQ_BASE_URL` as the HTTPS origin (for example, `https://your-app.example`), add `MEMORY_WORKER_TOKEN` as a repository Actions secret, and set the Actions variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED` to `true`. The workflow runs every five minutes and can also be started manually. It makes no calls until the opt-in variable is set.
6. Alternatively, schedule `POST /api/internal/hindsight-worker` with `Authorization: Bearer <MEMORY_WORKER_TOKEN>`, `Content-Type: application/json`, and body `{}` through a trusted hosting scheduler. Keep the token only in the scheduler secret store.
7. Use synthetic test records first. Confirm a queued interaction reaches Hindsight, then verify a later recall and source attribution.

The worker claims one item per request. A message is labelled queued when it is persisted to the outbox; it is not labelled retained until the worker confirms the provider operation.

## Verification status and limitations

The Neon repair branch now has a generated dependency lockfile and a GitHub Actions quality workflow. Its most recent run passed source checks, API/security contracts and browser-source audits, but TypeScript found worker-adapter typing errors that were corrected in a later commit. Re-run the full quality workflow before deployment; do not treat these earlier partial passes as a release certification.

The deployed Render service has previously built and started successfully on its older code branch. The Neon repair branch still needs a passing final CI run, Render deployment, HTTP `/api/health` and `/api/health/ready` checks, real Neon signup/sign-in/session tests, tenant-isolation tests and a Gemini live request. The Hindsight retain/recall round-trip and external WAF testing also remain unverified. The release is **not certified production-ready** until those gates pass.

See `VERIFICATION-REPORT.md`, `TESTING_REPORT.md`, `BLOCKING-SUPABASE-SCHEMA-MISMATCH.md (historical migration notes)`, `SECURITY.md`, `docs/DEPLOYMENT.md`, and `docs/HINDSIGHT-INTEGRATION.md` for the detailed security and release notes.
