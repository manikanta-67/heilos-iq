# HEILOS RecallIQ 2.0 Alpha 9 — integration repair verification report

**Source archive label:** HEILOS RecallIQ 2.0 Alpha 9  
**Internal package version:** `2.0.0-alpha.20`  
**Verification date:** 20 December 2026

## Summary

The original Next.js application, branding, layout, CSS and workspace functionality were retained. This repair addresses the source-level blockers identified in the audit without changing external Supabase/Hindsight projects or exposing credentials.

The live assistant now treats historical Hindsight recall as an optional enhancement. When tenant memory is disabled, not configured or unavailable, it continues with the selected organisation/customer/case and the authorised, non-internal current-case messages. It passes zero Hindsight memories to Gemini in those cases and reports `memoryRecallStatus` as `disabled`, `not_configured` or `unavailable`. A successful recall reports `available` only after each source message is verified in the same organisation/customer. Live mode never substitutes the deterministic demo assistant.

An opt-in GitHub Actions worker workflow was added. It runs every five minutes only when the repository Actions variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED` is explicitly set to `true`; it reads the deployment origin from `RECALLIQ_BASE_URL` and the private worker token from the `MEMORY_WORKER_TOKEN` Actions secret. The worker endpoint still validates its own server-side token and Hindsight/database configuration.

## Changes included

- Best-effort Hindsight recall with strict source provenance; current-case-only operation when memory is disabled or unavailable.
- Safe, allowlisted operational logging; no user prompt, customer identifiers, provider payload or credential values are logged by the new fallback path.
- Non-sensitive `memoryRecallStatus` response field.
- Opt-in five-minute GitHub Actions worker schedule with manual dispatch and private secret handling.
- Corrected the cloud readiness worker-scheduling status value so the existing warning is shown when scheduling cannot be verified.
- Updated README, deployment, API contract, Hindsight setup and release documentation.
- Added regression coverage for disabled, unconfigured and enabled recall modes, safe error classification and no demo substitution.
- No Supabase migration was moved, executed or applied. No provider credentials, database settings or external hosting settings were changed.

## Local verification — PASS

Command:

```bash
node scripts/run-local-release-checks.cjs
```

Result: **20/20 locally executable checks passed.** This includes configuration, backend/live-schema contract, static firewall, source syntax/imports, interactive controls, public assets, accessibility, CSS syntax/tokens, business/domain regression, upstream response bounds, Gemini provider contract, security policy tests, API validation, idempotency/worker policy, Hindsight content safety, Hindsight recall-result classification, the new optional-recall policy test opt-in worker scheduler security, and strict domain TypeScript.

Additional checks run directly:

- `node scripts/test-hindsight-recall-policy.cjs` — PASS.
- `node scripts/verify-backend-contract.cjs` — PASS.

The source scanner reported zero TypeScript/TSX syntax diagnostics, unresolved local imports, missing named exports or empty event handlers. The strict domain TypeScript project passed.

## Not verified / external release gates

| Gate | Status | Reason |
|---|---|---|
| Full Next.js TypeScript check | NOT RUN | Project-local Next.js dependencies are not installed in this environment. |
| Production build | NOT RUN | Project-local Next.js dependencies are not installed. |
| Playwright browser E2E | NOT RUN | Project-local Playwright package and browser binaries are absent. |
| Dependency audit | NOT REPRODUCIBLE | The source archive has no lockfile. |
| Gemini live Responses call | NOT RUN | No Gemini credential was provided; no key was generated or requested. |
| Supabase authentication/database/RPC | NOT RUN | No live credentials or test fixtures were supplied. |
| Additive Supabase migration | PENDING | It remains under `supabase/pending-migrations/` and must be reviewed/tested on an isolated branch created from the same baseline schema. Do not apply directly to production. |
| Hindsight live retain/recall | NOT RUN | No Hindsight credential was provided; tenant memory remains disabled by default. |
| GitHub Actions worker schedule | ADDED, NOT ACTIVATED | Repository Actions variable/secret and a deployed HTTPS origin must be configured by the project owner. |
| Cloudflare WAF/origin lockdown | NOT PERFORMED | Requires external hosting/Cloudflare account changes. |
| Independent penetration testing | NOT PERFORMED | Requires an external assessment. |

## Important Supabase dependency

The application uses the existing RecallIQ schema. Durable rate limiting, message idempotency and message/outbox persistence depend on RPCs and tables included in `supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql`. This migration is intentionally still quarantined. The code changes in this ZIP do not apply database SQL, and configured Supabase credentials alone do not make these missing database objects exist. Test the migration on an isolated branch, run `supabase/tests/recalliq_security_smoke.sql` and two-tenant acceptance tests, and obtain approval before production rollout.

## User setup remaining

1. Configure the Supabase public/server environment variables and validate the pending migration on an isolated database branch.
2. Configure `GEMINI_API_KEY` and `GEMINI_MODEL` in the server environment, then run `pnpm test:gemini:live`.
3. To enable historical memory, review consent/retention requirements, configure `HINDSIGHT_BASE_URL`, `HINDSIGHT_API_KEY`, `HINDSIGHT_ENABLE_TENANT_MEMORY=true` and `MEMORY_WORKER_TOKEN` server-side.
4. To activate the included scheduler, set GitHub Actions variable `RECALLIQ_BASE_URL`, GitHub Actions secret `MEMORY_WORKER_TOKEN` and variable `RECALLIQ_HINDSIGHT_WORKER_ENABLED=true`.
5. After dependencies are installed from a reviewed lockfile, run `pnpm typecheck`, `pnpm build` and `pnpm test:e2e`.

**Overall result:** source-level changes and all 18 local checks passed. Live service connectivity, the pending migration, full build and browser E2E remain unverified. This archive is not production-certified.
