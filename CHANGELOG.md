# HEILOS RecallIQ 2.0.0 — Alpha 20

## 2.0.0-alpha.20 — Gemini Provider Migration & Hindsight Memory Integration

- Replaced the OpenAI Responses integration with the native Google Gemini GenerateContent REST API.
- Configured Gemini through private server-side environment variables: `GEMINI_API_KEY` and `GEMINI_MODEL`.
- Preserved the existing assistant route contract, evidence-ID validation, Supabase message persistence and frontend request/response structure.
- Added Gemini structured JSON output, bounded response parsing, timeout handling and provider-safe error classification.
- Added an opt-in live Gemini smoke test.
- Removed the OpenAI provider module and OpenAI-specific live test.
- Added optional Hindsight-powered historical memory recall and retention workflows.
- Preserved strict tenant isolation and source provenance validation. Only verified, authorised message evidence can be supplied to Gemini.
- Made historical memory recall best-effort so Gemini can still answer using authorised current-case evidence when Hindsight is unavailable or disabled.
- Added the non-sensitive `memoryRecallStatus` response field and privacy-safe operational logging.
- Preserved explicit live/demo separation. Live requests never fall back to deterministic demo responses.
- Updated cloud readiness checks and existing provider labels for Gemini.
- Added an opt-in GitHub Actions worker schedule with manual dispatch and a five-minute cadence.
- Kept the additive Supabase migration quarantined pending staging validation, database rollout, consent review and live integration tests.
- Preserved the original frontend design, branding, layouts, styles, components and interactions.
- Added the official Hindsight open-source repository reference:

  **Hindsight GitHub:** https://github.com/hindsightai/hindsight

  **Hindsight Documentation:** https://hindsight.ai/docs

- No OpenAI SDK or additional package dependency was introduced for the Gemini provider migration.
- Full production readiness still requires successful Gemini connectivity, Supabase migration/RLS acceptance, Hindsight round-trip testing, browser E2E and independent security testing.

## 2.0.0-alpha.18 — Hindsight Egress Configuration & Recall Evidence Correctness

- Wired `HINDSIGHT_ALLOWED_HOSTS` into synthetic demo and tenant-memory Hindsight clients.
- Enforced exact hostname matching and rejected production loopback HTTP.
- Required a minimum 256-bit UTF-8 synthetic demo operator token.
- Added executable recall-result and environment-policy regression tests.
- Expanded the static security firewall verifier to 42 controls.
- Preserved the original Alpha 9 frontend and shared client files byte-for-byte.
- Kept live Supabase migration, Hindsight round-trip, browser E2E and independent security testing as release gates.

## 2.0.0-alpha.17 — Idempotency, Retry & API Contract Correctness

- Scoped interaction idempotency keys to authenticated actor, organisation, customer, ticket and conversation.
- Added transaction-safe validation of message and Hindsight outbox UUIDs.
- Added regression coverage for retries, cross-tenant isolation and malformed inputs.
- Improved transient Hindsight mapping retries and worker failure classification.
- Hardened backend contract checks and authentication validation.
- Preserved all original frontend components and interactions.
- Retained full build, E2E, migration and live Hindsight acceptance as release gates.

## Official Project References

- Hindsight Open Source: https://github.com/hindsightai/hindsight
- Hindsight Documentation: https://hindsight.ai/docs
- HEILOS RecallIQ: https://github.com/manikanta-67/

**Release note:** Alpha 20 introduces Gemini as the primary AI response provider while preserving optional Hindsight memory and the existing application architecture. Configuration and live integration testing remain necessary before production deployment.
