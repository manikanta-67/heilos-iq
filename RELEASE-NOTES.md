# Release notes — HEILOS RecallIQ Alpha 9 · 2.0.0-alpha.20

## Google Gemini provider migration, optional memory recall and worker scheduling

- Replaced the OpenAI provider with Google Gemini GenerateContent. Configure `GEMINI_API_KEY` and `GEMINI_MODEL` on the server; no frontend key or new package is required.
- Preserved the existing assistant route contract, verified evidence IDs, Supabase persistence, Hindsight workflows and demo/live separation.
- Added structured JSON output, bounded response parsing and a Gemini live smoke test (`pnpm test:gemini:live`).

- Live chat no longer fails solely because historical Hindsight recall is disabled or unavailable. It uses only the selected case and its verified messages in that situation.
- Hindsight memory is still strictly source-verified before it can be supplied to Gemini; no unverified memory or sample/demo memory is used.
- The API exposes `memoryRecallStatus` so clients can distinguish available, disabled, unconfigured and temporarily unavailable historical recall.
- Added an opt-in GitHub Actions schedule to invoke the protected memory worker every five minutes using repository Actions variables/secrets. It is inactive until explicitly enabled.
- Added regression tests for the new fallback behavior and scheduler opt-in/security contract; updated deployment guidance.

## Previous release — 2.0.0-alpha.18

## Hindsight egress configuration and recall evidence correctness

- Wired `HINDSIGHT_ALLOWED_HOSTS` to both tenant-memory and synthetic-demo Hindsight clients. Matching is exact-host only; URL suffixes, credentials, unexpected paths, redirects and production loopback HTTP remain blocked.
- Require at least 32 UTF-8 bytes for the synthetic demo operator token; `.env.example` now explains the required generation policy. This verifies minimum length, not randomness.
- Added accurate server-side classification for malformed provider results, valid but out-of-scope contexts, verified memories and valid memories omitted by the display cap. Previously invalid/out-of-scope/truncated result counts could be misreported.
- Added 22 Hindsight URL/allowlist checks, 5 demo-token checks, 7 trusted-IP checks and 7 CSP checks.
- Added 26 executable Hindsight recall-result assertions and included them in `check:local`, `verify:security`, `check:frontend` and `check:release`.
- Added a reproducible dependency-free local check runner (`pnpm check:local`) for all 17 local verification stages.
- Removed a now-unused duplicate server-side recall-scope validator.
- Preserved all 64 original frontend/shared files byte-for-byte. No UI component, visual styling, layout, public asset or interaction code changed.

## Release boundary

Local source, security-policy and domain tests passed in this environment. Full Next.js typecheck/build are blocked because dependencies are not installed (`next: not found`); no lockfile exists, so `npm audit` returns `ENOLOCK`; browser E2E and live integrations remain not run. The additive Supabase SQL remains quarantined and was not applied to the connected live project. Live Hindsight, Cloudflare WAF activation, origin lockdown and independent penetration testing remain release gates. This is not a certified production release and no 99/100 score is claimed.
