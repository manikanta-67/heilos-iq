## 2.0.0-alpha.20 — Gemini provider migration and optional memory recall

- Replaced the OpenAI Responses integration with the native Google Gemini GenerateContent REST API. The provider remains server-only and accepts `GEMINI_API_KEY` and `GEMINI_MODEL` from the private environment.
- Preserved the assistant route contract, evidence-ID validation, Supabase message persistence, Hindsight recall/retention workflow, and existing frontend request/response shape.
- Added Gemini structured JSON output, bounded response parsing, timeout handling, provider-safe error classification, and an opt-in live smoke test.
- Updated cloud readiness to report Gemini configuration and changed only the existing provider labels; no layout, styles, branding or interactions were redesigned.
- Removed the OpenAI provider module and OpenAI-specific live test. No SDK or package dependency was added.
- Made tenant Hindsight recall best-effort in live chat. When historical recall is disabled, missing credentials or temporarily unavailable, Gemini can still answer from the currently authorised case and message evidence.
- Kept strict provenance validation: no Hindsight memory is supplied to Gemini unless its source ID resolves to a non-internal message in the same organisation/customer.
- Added the non-sensitive `memoryRecallStatus` response field and allowlisted operational logging that does not include prompts, provider payloads, identifiers or credentials.
- Preserved explicit live/demo separation; the live route never substitutes local deterministic demo answers.
- Added an opt-in GitHub Actions worker schedule (five-minute cadence, manual dispatch) using a repository variable and private secret; it remains inactive until explicitly enabled.
- Corrected the cloud-readiness scheduler status token and added regression coverage for disabled, unconfigured and ready recall modes, safe error classification and current-case-only fallback.
- Kept the additive Supabase migration quarantined. External database rollout, credentials, consent review and live integration tests remain required before enabling retention.

## 2.0.0-alpha.18 — Hindsight egress configuration and recall evidence correctness

- Wired `HINDSIGHT_ALLOWED_HOSTS` into both the synthetic demo and tenant-memory Hindsight clients; exact hostname matching remains mandatory and production loopback HTTP is rejected.
- Require a minimum 256-bit UTF-8 synthetic demo operator token and trim server-side Hindsight configuration values before validation.
- Replaced inaccurate synthetic recall suppression counters with typed classification for malformed, out-of-scope, verified and valid-but-not-displayed results.
- Added executable recall-result tests for missing fields, invalid IDs/types, mismatched context, text bounds, result limits and empty responses.
- Added executable environment allowlist and demo-operator-token policy tests; expanded the static firewall verifier to 42 controls.
- Kept the original Alpha 9 frontend and shared client files byte-identical; no visual component, style, layout or UI interaction changed.
- Full Next.js build, live Supabase migration/RLS acceptance, live Hindsight round-trip, browser E2E and independent security testing remain release gates.

## 2.0.0-alpha.17 — Idempotency, retry and API contract correctness

- Scoped interaction idempotency keys to authenticated actor, organisation, customer, ticket and conversation so repeated message text cannot collide across cases.
- Fail closed unless the transaction RPC confirms valid message and Hindsight outbox UUIDs.
- Added executable regression tests for deterministic same-scope retries, cross-tenant/case isolation, malformed key inputs and worker failure classification.
- Made transient Hindsight customer-bank mapping reads/writes retryable; permanent tenant mismatch and invalid source records remain terminal.
- Added a durable rate limit to the cloud readiness endpoint and expanded backend contract checks.
- Applied the same strict internationalized-domain email parser to sign-in, sign-up and customer creation.
- Replaced stale Alpha 14/16 verification metadata with current Alpha 17 test results and release gates.
- Preserved all original frontend/shared application files; no frontend component, layout, style or interaction was changed.
- Full Next.js typecheck/build, E2E, migration execution, live Hindsight acceptance and independent penetration testing remain release gates.

# Changelog

## 2.0.0-alpha.10 — Frontend quality pass

- Improved typography, hierarchy, card spacing, responsive behavior and touch targets.
- Added explicit frontend-preview/local-demo context to the application shell.
- Improved search and dashboard range/filter accessibility semantics.
- Published the frontend API contract for separately implemented cloud and Hindsight services.
- Removed backend implementation, deployment-specific service code and the synthetic 80 MB benchmark fixture from this frontend-only package.
- Split workspace components by domain and shared UI primitives.
- Split the global stylesheet into seven ordered, smaller modules.
- Preserved the existing workspace components and pure domain logic.

## 2.0.0-alpha.11 — Interaction and accessibility hardening

- Added a comprehensive source-level interactive control scanner for no-op callbacks, button names, field labels and anchor safety.
- Added keyboard command-palette, all-workspace navigation, 320-pixel mobile and skip-link Playwright scenarios.
- Improved main landmark semantics, dialog help text, focus management and voice control labelling.
- Refined responsive visual hierarchy and readability across workspace surfaces.
- Added the interaction audit to the `check:frontend` quality command and updated evidence reports.


## 2.0.0-alpha.12 — Accessibility, responsive and live-metric hardening

- Added a final shared quality stylesheet for readable text hierarchy, responsive overflow protection and consistent touch targets.
- Raised light-theme semantic text colors to pass automated WCAG AA 4.5:1 contrast checks on their intended surfaces; improved dark-theme semantic text contrast.
- Made the mobile navigation drawer unavailable to keyboard users while closed; added modal focus containment, Escape close, focus restoration and background scroll locking.
- Replaced a render-only clock pulse with a live clock state wired into dashboard deadline metrics and activity-series calculations; refreshes after tab visibility changes.
- Removed the collision with the browser private-window shortcut by moving the create-case shortcut to Alt+Shift+N.
- Added regression coverage for deadline-boundary transitions, mobile drawer focus management and theme contrast checks.


## 2.0.0-alpha.13 — Backend and security hardening

- Preserved original Alpha 9 frontend source and assets byte-for-byte.
- Aligned Cloud Workspace API routes to the existing RecallIQ database schema.
- Added transaction-safe customer creation and server retry keys for unchanged UI forms.
- Made Hindsight outbox completion/failure and operation history atomic.
- Tightened request firewall, worker token, rate limits, tenant boundaries and audit writes.
- Quarantined the additive SQL outside the auto-discovered Supabase migration directory until staging validation.
- Added Cloudflare WAF/origin-lockdown deployment guidance and security smoke tests.
- Full build, browser E2E, live migration/provider tests and independent penetration testing remain release gates.


## 2.0.0-alpha.14 — Security policy tests and audit hardening

- Preserved all original frontend/shared application-logic files byte-for-byte; provider URL restrictions now live in server-only modules.
- Added executable policy tests for exact-host Hindsight egress, redirect-resistant request paths, trusted Cloudflare IP validation and nonce CSP behavior.
- Added independent per-account authentication rate limits and optional trusted-network limits.
- Hardened the pending database migration with `PUBLIC`/`anon`/`authenticated` write revocations and append-only audit/ticket-event triggers.
- Expanded the source firewall verifier to 25 controls and documented all runtime/database/provider blockers honestly.
- Full build, SQL execution, live Hindsight, E2E, edge WAF and independent penetration testing remain release gates.


## 2.0.0-alpha.15 — Data integrity and validation hardening

- Replaced idempotency payload fingerprints with full SHA-256 digests.
- Fixed ticket deletion audit handling so the AFTER DELETE trigger does not insert a dangling ticket-event foreign key.
- Enforced append-only audit/event records against TRUNCATE as well as UPDATE/DELETE, including service-role sessions.
- Tightened customer email/phone and case priority/channel input validation to reject malformed JSON types instead of silently defaulting them.
- Made case listing fail closed if a ticket's required conversation cannot be revalidated rather than silently omitting the ticket.
- Defaulted an omitted organisation timezone only; invalid provided values are rejected and validated again by the database RPC.
- Extended static security contracts and the staging-only SQL smoke test for the new invariants.
- Preserved frontend files byte-for-byte; live migration, provider tests, full build and E2E remain release gates.


## 2.0.0-alpha.16 — Strict request parsing and database integrity fixes

- Extracted strict optional email/phone, enum and timezone parsers into a shared server-only API validation module, with executable regression coverage.
- Kept malformed JSON types from being silently coerced to null/default values.
- Failed closed rather than silently omitting support cases when their required conversation cannot be revalidated.
- Upgraded database idempotency fingerprints to SHA-256.
- Fixed ticket DELETE auditing to avoid inserting ticket-event rows with a dangling ticket foreign key.
- Added append-only TRUNCATE revocation and statement triggers for audit and ticket-event records.
- Extended backend contract and firewall verifiers and staging-only SQL smoke tests.
- Frontend and client-facing interaction source remains unchanged. Live SQL migration execution, provider connectivity, full Next.js build and browser E2E remain external release gates.

- Disabled direct customer deletion until an archive/retention flow can preserve the immutable ticket and message history that currently cascades from customers.

- Mirrored bounded international phone validation inside the SECURITY DEFINER customer RPC and reject invalid worker claim identifiers/batch limits at the database boundary.
- Corrected the interaction API's response label to `memoryOutboxId`; the referenced UUID is an outbox row, not a `memory_operations` row.

- Made the transaction RPC's returned outbox identifier explicit (`outbox_id`) and reject NULL priority/channel values directly in the database function, not only at the API boundary.

## 2.0.0-alpha.18 — Hindsight egress configuration and recall evidence correctness

- Wired `HINDSIGHT_ALLOWED_HOSTS` into both the synthetic demo and tenant-memory Hindsight clients; exact hostname matching remains mandatory and production loopback HTTP is rejected.
- Require a minimum 256-bit UTF-8 synthetic demo operator token and trim server-side Hindsight configuration values before validation.
- Replaced inaccurate synthetic recall suppression counters with typed classification for malformed, out-of-scope, verified and valid-but-not-displayed results.
- Added executable recall-result tests for missing fields, invalid IDs/types, mismatched context, text bounds, result limits and empty responses.
- Added executable environment allowlist and demo-operator-token policy tests; expanded the static firewall verifier to 42 controls.
- Kept the original Alpha 9 frontend and shared client files byte-identical; no visual component, style, layout or UI interaction changed.
- Full Next.js build, live Supabase migration/RLS acceptance, live Hindsight round-trip, browser E2E and independent security testing remain release gates.

## 2.0.0-alpha.17 — Idempotency, retry and API contract correctness

- Scoped interaction idempotency keys to authenticated actor, organisation, customer, ticket and conversation so repeated message text cannot collide across cases.
- Fail closed unless the transaction RPC confirms valid message and Hindsight outbox UUIDs.
- Added executable regression tests for deterministic same-scope retries, cross-tenant/case isolation, malformed key inputs and worker failure classification.
- Made transient Hindsight customer-bank mapping reads/writes retryable; permanent tenant mismatch and invalid source records remain terminal.
- Added a durable rate limit to the cloud readiness endpoint and expanded backend contract checks.
- Applied the same strict internationalized-domain email parser to sign-in, sign-up and customer creation.
- Replaced stale Alpha 14/16 verification metadata with current Alpha 17 test results and release gates.
- Preserved all original frontend/shared application files; no frontend component, layout, style or interaction was changed.
- Full Next.js typecheck/build, E2E, migration execution, live Hindsight acceptance and independent penetration testing remain release gates.

# Changelog

## 2.0.0-alpha.10 — Frontend quality pass

- Improved typography, hierarchy, card spacing, responsive behavior and touch targets.
- Added explicit frontend-preview/local-demo context to the application shell.
- Improved search and dashboard range/filter accessibility semantics.
- Published the frontend API contract for separately implemented cloud and Hindsight services.
- Removed backend implementation, deployment-specific service code and the synthetic 80 MB benchmark fixture from this frontend-only package.
- Split workspace components by domain and shared UI primitives.
- Split the global stylesheet into seven ordered, smaller modules.
- Preserved the existing workspace components and pure domain logic.

## 2.0.0-alpha.11 — Interaction and accessibility hardening

- Added a comprehensive source-level interactive control scanner for no-op callbacks, button names, field labels and anchor safety.
- Added keyboard command-palette, all-workspace navigation, 320-pixel mobile and skip-link Playwright scenarios.
- Improved main landmark semantics, dialog help text, focus management and voice control labelling.
- Refined responsive visual hierarchy and readability across workspace surfaces.
- Added the interaction audit to the `check:frontend` quality command and updated evidence reports.


## 2.0.0-alpha.12 — Accessibility, responsive and live-metric hardening

- Added a final shared quality stylesheet for readable text hierarchy, responsive overflow protection and consistent touch targets.
- Raised light-theme semantic text colors to pass automated WCAG AA 4.5:1 contrast checks on their intended surfaces; improved dark-theme semantic text contrast.
- Made the mobile navigation drawer unavailable to keyboard users while closed; added modal focus containment, Escape close, focus restoration and background scroll locking.
- Replaced a render-only clock pulse with a live clock state wired into dashboard deadline metrics and activity-series calculations; refreshes after tab visibility changes.
- Removed the collision with the browser private-window shortcut by moving the create-case shortcut to Alt+Shift+N.
- Added regression coverage for deadline-boundary transitions, mobile drawer focus management and theme contrast checks.


## 2.0.0-alpha.13 — Backend and security hardening

- Preserved original Alpha 9 frontend source and assets byte-for-byte.
- Aligned Cloud Workspace API routes to the existing RecallIQ database schema.
- Added transaction-safe customer creation and server retry keys for unchanged UI forms.
- Made Hindsight outbox completion/failure and operation history atomic.
- Tightened request firewall, worker token, rate limits, tenant boundaries and audit writes.
- Quarantined the additive SQL outside the auto-discovered Supabase migration directory until staging validation.
- Added Cloudflare WAF/origin-lockdown deployment guidance and security smoke tests.
- Full build, browser E2E, live migration/provider tests and independent penetration testing remain release gates.


## 2.0.0-alpha.14 — Security policy tests and audit hardening

- Preserved all original frontend/shared application-logic files byte-for-byte; provider URL restrictions now live in server-only modules.
- Added executable policy tests for exact-host Hindsight egress, redirect-resistant request paths, trusted Cloudflare IP validation and nonce CSP behavior.
- Added independent per-account authentication rate limits and optional trusted-network limits.
- Hardened the pending database migration with `PUBLIC`/`anon`/`authenticated` write revocations and append-only audit/ticket-event triggers.
- Expanded the source firewall verifier to 25 controls and documented all runtime/database/provider blockers honestly.
- Full build, SQL execution, live Hindsight, E2E, edge WAF and independent penetration testing remain release gates.


## 2.0.0-alpha.15 — Data integrity and validation hardening

- Replaced idempotency payload fingerprints with full SHA-256 digests.
- Fixed ticket deletion audit handling so the AFTER DELETE trigger does not insert a dangling ticket-event foreign key.
- Enforced append-only audit/event records against TRUNCATE as well as UPDATE/DELETE, including service-role sessions.
- Tightened customer email/phone and case priority/channel input validation to reject malformed JSON types instead of silently defaulting them.
- Made case listing fail closed if a ticket's required conversation cannot be revalidated rather than silently omitting the ticket.
- Defaulted an omitted organisation timezone only; invalid provided values are rejected and validated again by the database RPC.
- Extended static security contracts and the staging-only SQL smoke test for the new invariants.
- Preserved frontend files byte-for-byte; live migration, provider tests, full build and E2E remain release gates.


## 2.0.0-alpha.16 — Strict request parsing and database integrity fixes

- Extracted strict optional email/phone, enum and timezone parsers into a shared server-only API validation module, with executable regression coverage.
- Kept malformed JSON types from being silently coerced to null/default values.
- Failed closed rather than silently omitting support cases when their required conversation cannot be revalidated.
- Upgraded database idempotency fingerprints to SHA-256.
- Fixed ticket DELETE auditing to avoid inserting ticket-event rows with a dangling ticket foreign key.
- Added append-only TRUNCATE revocation and statement triggers for audit and ticket-event records.
- Extended backend contract and firewall verifiers and staging-only SQL smoke tests.
- Frontend and client-facing interaction source remains unchanged. Live SQL migration execution, provider connectivity, full Next.js build and browser E2E remain external release gates.

- Disabled direct customer deletion until an archive/retention flow can preserve the immutable ticket and message history that currently cascades from customers.

- Mirrored bounded international phone validation inside the SECURITY DEFINER customer RPC and reject invalid worker claim identifiers/batch limits at the database boundary.
- Corrected the interaction API's response label to `memoryOutboxId`; the referenced UUID is an outbox row, not a `memory_operations` row.

- Made the transaction RPC's returned outbox identifier explicit (`outbox_id`) and reject NULL priority/channel values directly in the database function, not only at the API boundary.
