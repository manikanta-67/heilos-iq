# HEILOS RecallIQ — repaired source package

**Product:** Evidence-backed customer continuity workspace  
**Source archive label:** HEILOS RecallIQ 2.0 Alpha 9  
**Internal package version:** `2.0.0-alpha.20`  
**Frontend:** Existing dashboard, branding, workspace components and visual design retained  
**Release posture:** Gemini GenerateContent is wired server-side; provider credentials, Supabase schema rollout, worker scheduling activation, build and live acceptance tests remain external release gates.

HEILOS RecallIQ is a customer-support continuity workspace. This repair keeps the existing Next.js application and design, and connects the existing assistant panel to a server-side live route. The implementation continues to use the existing RecallIQ database model (`organisations`, `organisation_members`, `customers`, `conversations`, `tickets`, `messages`, `customer_memory_banks`, `memory_operations` and `audit_events`) rather than creating a parallel schema.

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

This repair could not install dependencies in the current execution environment because the package registry returned a DNS/network resolution failure. Therefore the following have **not** been represented as passed: a complete dependency install, full Next.js typecheck, production build, Playwright browser suite, Gemini live request, Supabase Auth/database connectivity, Hindsight retain/recall round-trip, pending migration application or external WAF/penetration testing.

The included source-level and local policy checks should be run after `pnpm install`. The Gemini smoke test can be run locally when your `.env.local` contains credentials. Supabase and Hindsight still require a configured isolated project and live provider credentials. The release is **not certified production-ready** until those gates pass.

See `VERIFICATION-REPORT.md`, `TESTING_REPORT.md`, `BLOCKING-SUPABASE-SCHEMA-MISMATCH.md`, `SECURITY.md`, `docs/DEPLOYMENT.md`, and `docs/HINDSIGHT-INTEGRATION.md` for the detailed security and release notes.
