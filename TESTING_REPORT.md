# HEILOS RecallIQ 2.0 Alpha 9 — testing report

**Source archive label:** HEILOS RecallIQ 2.0 Alpha 9  
**Internal package version:** `2.0.0-alpha.20`  
**Date:** 20 December 2026

## Local source/policy/domain checks — PASS

Executed:

```bash
node scripts/run-local-release-checks.cjs
```

**Result: 20/20 locally executable stages passed.**

| Check | Result |
|---|---|
| Application configuration | PASS — 47 required files, strict TypeScript configuration, size budgets and 43 browser scenarios. |
| Backend contract | PASS — 14 route contracts and 15 baseline/additive table expectations; includes optional Hindsight recall, Gemini GenerateContent, idempotency, worker and database boundaries. |
| Static firewall controls | PASS — 42 defensive source controls. This is not an external WAF check or penetration test. |
| Source syntax/import scan | PASS — 87 source files; zero TS/TSX syntax diagnostics, unresolved local imports, missing named exports or empty handlers. Not a semantic full-app TypeScript check. |
| Interactive controls | PASS — 38 TS/TSX files, 314 handlers, 183 buttons, 84 native form fields, 15 forms and 3 anchors; zero detected interaction or accessible-name defects. |
| Public assets | PASS — all 3 root-relative asset references resolve. |
| Accessibility source checks | PASS — 34 light/dark contrast pairs, minimum measured ratio 4.57:1; keyboard-managed mobile drawer and coarse-pointer target checks passed. |
| CSS syntax/token audit | PASS — 9 stylesheets, 2,184 rules, 7,212 declarations; 75 custom properties declared and 53 referenced; no undefined variables. |
| Business/domain regression | PASS — existing tests covering SLA, commitments, evidence, continuity, workflow simulation, import safety, assistant grounding, CSV formula neutralization and related domain invariants. |
| Upstream response bounds | PASS — normal/empty bodies, declared oversize, streamed cancellation, invalid UTF-8 and invalid limits. |
| Gemini provider contract | PASS — server-only credential handling, GenerateContent request shape, JSON schema, bounded parsing, safe error categories and route wiring. |
| Security policy behavior | PASS — 41 assertions covering Hindsight URL/allowlist, operator-token, trusted client-IP and CSP controls. |
| API input validation | PASS — 39 cases covering contact values, enums, malformed JSON and timezone bounds. |
| Idempotency/worker policy | PASS — 10 scoped idempotency cases and 18 Hindsight retry/terminal classification cases. |
| Hindsight content safety | PASS — 10 cases covering untrusted input, prompt-injection text, evidence rules and field bounds. |
| Hindsight recall classification | PASS — 26 assertions covering malformed records, out-of-scope records, verified results, bounded text and empty/truncated responses. |
| Optional Hindsight recall policy | PASS — feature disabled, missing credentials, configured mode, allowlisted error reporting and current-case-only fallback without demo substitution. |
| Opt-in Hindsight worker scheduler | PASS — five-minute cadence, manual dispatch, explicit opt-in, HTTPS origin, private token length and no token echo. |
| Strict domain TypeScript | PASS — `tsc --noEmit --incremental false -p tsconfig.domain.json`. |

## Behavior covered by the changes

- Hindsight recall is optional in the live assistant. `disabled`, `not_configured` or provider/provenance failure does not prevent Gemini from answering from the selected case's authorised Supabase records.
- A Hindsight memory is included only after its source ID resolves to a non-internal message in the same organisation and customer.
- The route returns `memoryRecallStatus` with one of `available`, `disabled`, `not_configured` or `unavailable`.
- Live-mode failures remain errors; the live assistant does not silently substitute deterministic demo output.
- An opt-in GitHub Actions scheduler calls the private worker every five minutes after its Actions variable/secret have been configured and explicit enablement is set.

## Integration paths implemented but not live-verified

| Integration | Live test status |
|---|---|
| Gemini GenerateContent API | NOT RUN — no API credential supplied. Run `pnpm test:gemini:live` after configuring server environment. |
| Supabase Auth/database | NOT RUN — requires the target project's actual schema, policies, staged test users and valid server/public credentials. |
| Hindsight retain/recall | NOT RUN — no Hindsight credential supplied; tenant memory remains disabled by default. |
| GitHub Actions worker schedule | ADDED, NOT ACTIVATED — requires repository Actions variable `RECALLIQ_BASE_URL`, secret `MEMORY_WORKER_TOKEN`, and variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED=true`. |

## Blocked / NOT RUN

| Check | Status | Reason |
|---|---|---|
| Dependency installation | BLOCKED | No project-local `node_modules` or lockfile is included; this environment did not have a network install available. |
| Full application TypeScript check | NOT RUN | Next.js type generation and full project dependencies are unavailable. |
| Next.js production build | NOT RUN | Project dependencies are unavailable. |
| Playwright browser E2E | NOT RUN | Project-local Playwright package and browser binaries are absent. |
| Dependency audit | NOT REPRODUCIBLE | No lockfile exists. |
| Gemini live request | NOT RUN | No user API key supplied. |
| Supabase live sign-in/database/RPC test | NOT RUN | No live credentials or test-user fixtures supplied. |
| Pending SQL migration and security smoke test | NOT RUN | Must first be reviewed and run on an isolated branch with the same baseline schema; no migration was applied. |
| Cross-tenant/RLS tests | NOT RUN | Requires staged organisations/users and actual policy execution. |
| Hindsight live retain/recall | NOT RUN | No API key supplied; tenant memory disabled by default. |
| Cross-session Hindsight recall | NOT RUN | Requires a successful live retain plus a separate authenticated recall. |
| Cloudflare WAF/origin lock-down | NOT PERFORMED | Requires target hosting/Cloudflare account changes. |
| Independent penetration/DDoS testing | NOT PERFORMED | External security assessment not available in this environment. |

## Windows PowerShell reproduction

From the project root after adding your own server-side environment settings to `.env.local`:

```powershell
corepack enable
corepack prepare pnpm@12.26.0 --activate
Copy-Item .env.example .env.local
notepad .env.local
pnpm install
pnpm check:local
pnpm typecheck
pnpm build
pnpm test:e2e
pnpm dev
```

Run the Gemini smoke test separately after configuring `GEMINI_API_KEY` and `GEMINI_MODEL`:

```powershell
pnpm test:gemini:live
```

The additive SQL stays in `supabase/pending-migrations/`; test it only on an isolated branch based on the existing baseline schema. Do not apply the pending migration directly to production from this archive.

**Overall result:** 20 local source/policy/domain checks passed. Full build and live integration acceptance remain unverified; do not describe this package as production-certified until those checks pass.
