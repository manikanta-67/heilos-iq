# HEILOSIQ (HEILOS RecallIQ)

> **[Open the HEILOS IQ website](https://manikanta-67.github.io/heilos-iq/)**  
> This is the live GitHub Pages frontend preview. The dashboard's local demo interface is available there; cloud sign-in, Gemini, Supabase API routes and Hindsight need a separate Next.js server deployment and are not active on static Pages.

> **Authentication and live deployment:** see [docs/AUTHENTICATION-AND-DEPLOYMENT.md](docs/AUTHENTICATION-AND-DEPLOYMENT.md) for the components, request flow, cookie/token handling, server deployment, Supabase migration gate, and Hindsight worker setup.

**Product:** Evidence-backed customer continuity workspace  
**Source archive label:** HEILOS RecallIQ 2.0 Alpha 9  
**Internal package version:** `2.0.0-alpha.20`  
**Frontend:** Existing dashboard, branding, workspace components and visual design retained  
**Release posture:** Gemini GenerateContent is wired server-side; provider credentials, Supabase schema rollout, worker scheduling activation, build and live acceptance tests remain external release gates.

HEILOSIQ is a customer-support continuity workspace for evidence-backed customer context, support workflows and operational intelligence. The existing Next.js application and design use the RecallIQ database model (`organisations`, `organisation_members`, `customers`, `conversations`, `tickets`, `messages`, `customer_memory_banks`, `memory_operations` and `audit_events`) rather than creating a parallel schema.

## Technologies and integrations

- Next.js 16, React 19 and TypeScript for the web application and server routes.
- Tailwind CSS 4 and existing React components for the interface.
- Supabase Auth and Postgres for authentication and application data.
- Google Gemini GenerateContent for server-side assistant responses.
- Optional Hindsight customer-memory recall and retention; disabled by default and dependent on external service configuration and database setup.

## Hindsight reference

[Hindsight](https://github.com/vectorize-io/hindsight) is an open-source memory system referenced as a memory-layer technology for HEILOSIQ. This project includes optional server-side connector and worker code, but the live Hindsight path is not enabled by default and is not certified as operational without the external credentials, schema rollout and scheduler described below.

## What was repaired

- Replaced the OpenAI Responses provider with the native Google Gemini GenerateContent API. The existing `createGroundedResponse()` interface, evidence validation, chat route and frontend request contract remain unchanged. No Gemini SDK/package installation is required.

- The assistant now checks the Supabase session when opened. Signed-in users can select an organisation, customer and support case and send messages through `POST /api/assistant/chat`.
- The server API re-verifies the user and organisation role and loads only the selected customer's ticket/conversation and case messages. Customer-level Hindsight recall is an optional enhancement when tenant memory is enabled.
- Hindsight results are accepted only when their source context resolves to a real, non-internal `messages` row in the same organisation and customer. If Hindsight is disabled or unavailable, the assistant continues using only the authorised current-case evidence; it does not invent historical context.
- Google Gemini is called server-side through `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, using `GEMINI_API_KEY` and `GEMINI_MODEL`. The request is stateless and uses Gemini structured JSON output through `responseMimeType` and `responseJsonSchema`.
- The assistant validates every returned evidence ID against the server-built evidence map before displaying it.
- After evidence validation, the authenticated interaction is recorded through the existing `record_recalliq_message` RPC, which writes the message and Hindsight outbox entry atomically. The assistant shows a confirmation that case history was saved and retention is queued.
- Live-mode errors stay errors. The client does not silently substitute local deterministic demo replies when a live request fails.
- The original local demo experience remains available when no authenticated Supabase session is present, and as an explicit preview choice when the cloud session cannot be verified.
- Attachments remain preview-only in the local demo. They are intentionally disabled in live mode because a secure upload/document extraction pipeline is not part of this package.
- Supabase configuration accepts the requested environment aliases. Secret credentials remain server-only.
- `.env.example`, PowerShell setup steps, a live Gemini smoke-test script and backend verification checks have been updated.

## Assistant data flow

`User question → Supabase session verification → organisation membership check → selected customer/ticket/conversation reads → Hindsight customer-bank recall → source verification → Gemini GenerateContent API → evidence-ID validation → record_recalliq_message RPC → assistant UI`

The question is persisted as an authenticated agent interaction in `messages` and queued for Hindsight retention. The generated AI answer and its evidence labels are retained in the browser's bounded local chat history; the AI answer is not inserted as a second database message. The worker retains the queued source interaction only after a provider-confirmed Hindsight response. The API response includes `memoryRecallStatus` (`available`, `disabled`, `not_configured`, or `unavailable`) so clients can distinguish current-case-only answers from answers that also used verified historical memories.

## Requirements

- Node.js `22.13+` (the package was authored against Node.js 22.16+).
- Corepack and pnpm `12.26.0` (pinned in `package.json`).
- A Supabase project with the existing RecallIQ baseline schema and a separate isolated test branch for the pending additive migration.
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

Fill `.env.local` with your own values. The current-case live assistant requires the Supabase URL + public/anon key, the Supabase server secret key, `GEMINI_API_KEY`, and `GEMINI_MODEL`. Historical customer-memory recall additionally requires `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY`. Hindsight tenant memory is disabled by default; the assistant can still answer from the selected case's verified records while historical recall is unavailable. Enable `HINDSIGHT_ENABLE_TENANT_MEMORY=true` and configure `MEMORY_WORKER_TOKEN` only after the consent, retention, staging-schema, and tenant-isolation safeguards below have been completed.

Then install and run the app:

```powershell
pnpm install
pnpm check:local
pnpm typecheck
pnpm build
pnpm dev
```

Open `http://localhost:3000`. In **Settings → Integrations**, create/sign into a Supabase account and confirm the cloud readiness status. The assistant then detects the session and offers organisation, customer and case selectors.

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

Open `http://localhost:3000`. The local demo experience is available without a signed-in Supabase session. Live assistant and cloud features require the relevant server-side credentials and configured Supabase project. For checks, run `pnpm check:local`, `pnpm typecheck`, and `pnpm build` separately.

## Project structure

- `app/` — Next.js pages, layout, styles and API routes.
- `components/` — dashboard, assistant and workspace UI.
- `lib/` — domain logic, provider clients, Supabase helpers and server policies.
- `public/` and `styles/` — branded assets and application styles.
- `docs/` — architecture, API, deployment and integration notes.
- `scripts/` and `e2e/` — local verification scripts and browser tests.
- `supabase/` — security tests and migration SQL, including migrations held pending review.

## Environment variables and secret handling

Copy `.env.example` to `.env.local`; never edit `.env.example` with real credentials.

| Variable | Purpose | Browser-safe? |
|---|---|---|
| `GEMINI_API_KEY` | Gemini API credential | No |
| `GEMINI_MODEL` | Model name enabled for your API project | No — configure it only in the server environment |
| `SUPABASE_URL` | Server Supabase project URL alias | Not exposed by this app |
| `SUPABASE_ANON_KEY` | Supabase public/anon key alias | Public credential; do not use a secret/service key here |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy privileged Supabase key fallback | No |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser-safe Supabase project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase publishable key | Yes |
| `SUPABASE_SECRET_KEY` | Preferred server-only Supabase secret key | No |
| `HINDSIGHT_API_KEY` | Hindsight API credential | No |
| `HINDSIGHT_BASE_URL` | Hindsight service base URL | Server-side only in this app |
| `HINDSIGHT_ENABLE_TENANT_MEMORY` | Explicitly enables customer-bank recall and worker retention | No |
| `MEMORY_WORKER_TOKEN` | Private bearer token for the scheduled worker | No |
| `HINDSIGHT_DEMO_OPERATOR_TOKEN` | Separate token for synthetic demo endpoints | No |

Use only the Supabase publishable/anon credential in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never put Gemini, Hindsight, Supabase secret/service-role or worker tokens in a `NEXT_PUBLIC_` variable, browser code, screenshots, chat messages or GitHub. `.env.local` is ignored by Git. Do not paste credentials into support requests.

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

## Supabase schema safety — read before deployment

The existing RecallIQ Supabase project uses the established British-spelling schema. The additive application SQL is deliberately **not** in `supabase/migrations/`; it is quarantined at:

`supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql`

The source archive does not include the three original baseline migration files. Recreate/use an isolated database branch that already has the same baseline schema, review the full additive migration and DDL diff, apply it only to that isolated branch, then run `supabase/tests/recalliq_security_smoke.sql` and authenticated two-tenant acceptance tests. Do not move the pending SQL to the auto-discovered migration directory or apply it to production until it has passed review and staging verification. No migration was applied by this repair.

The application readiness route checks for the required schema/functions/RLS. Cloud operations will stay unavailable until the active database passes that readiness check. The chat and interaction paths also depend on the additive migration's rate-limit and message/outbox RPCs; putting SQL in the ZIP does not apply it to your Supabase project.

## Hindsight setup and worker scheduling

1. Verify the isolated Supabase migration and two-tenant security tests first.
2. Set `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY` on the server.
3. Generate at least 32 random bytes for `MEMORY_WORKER_TOKEN`.
4. Review customer consent, data processing, retention and deletion obligations before setting `HINDSIGHT_ENABLE_TENANT_MEMORY=true`.
5. To use the included GitHub Actions scheduler, add the repository Actions variable `RECALLIQ_BASE_URL` as the HTTPS origin (for example, `https://your-app.example`), add `MEMORY_WORKER_TOKEN` as a repository Actions secret, and set the Actions variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED` to `true`. The workflow runs every five minutes and can also be started manually. It makes no calls until the opt-in variable is set.
6. Alternatively, schedule `POST /api/internal/hindsight-worker` with `Authorization: Bearer <MEMORY_WORKER_TOKEN>`, `Content-Type: application/json`, and body `{}` through a trusted hosting scheduler. Keep the token only in the scheduler secret store.
7. Use synthetic test records first. Confirm a queued interaction reaches Hindsight, then verify a later recall and source attribution.

The worker claims one item per request. A message is labelled queued when it is persisted to the outbox; it is not labelled retained until the worker confirms the provider operation.

## Verification status and limitations

The locked dependency install (`pnpm install --frozen-lockfile`) and `pnpm check:local` completed successfully for this repository update. A production build is still blocked: the default Turbopack build reports a Tailwind `@custom-variant dark` error, while the webpack build compiles but reports TypeScript errors in API routes, components and Playwright configuration. The full typecheck and production build are therefore **not** represented as passed.

The Playwright browser suite, Gemini live request, Supabase Auth/database connectivity, Hindsight retain/recall round-trip, pending migration application and external WAF/penetration testing have not been run. The Gemini smoke test can be run locally when `.env.local` contains credentials. Supabase and Hindsight still require a configured isolated project and live provider credentials. The release is **not certified production-ready** until those gates pass.

See `VERIFICATION-REPORT.md`, `TESTING_REPORT.md`, `BLOCKING-SUPABASE-SCHEMA-MISMATCH.md`, `SECURITY.md`, `docs/DEPLOYMENT.md`, and `docs/HINDSIGHT-INTEGRATION.md` for the detailed security and release notes.
