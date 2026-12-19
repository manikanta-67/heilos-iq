# HEILOS RecallIQ Alpha 9 — engineering report

**Build:** `2.0.0-alpha.20`  
**Assessment date:** 20 December 2026  
**Original frontend preservation:** 62/64 original frontend/shared files remain SHA-256 identical; 97/97 original source/artifact paths remain present. The two changed frontend components only update provider status/readiness wording; no UI redesign, CSS, layout, asset or interaction changes were made.  
**Target:** 99/100. This is an engineering target, not an awarded or certified score.

## 1. Existing architecture and database

The project is a Next.js 16 / React 19 / TypeScript application. The existing Alpha 9 front end contains 15 workspace destinations and domain logic for metrics, commitments, evidence, continuity, conflict review, workflow simulation, analytics and local demonstration behavior.

The connected Supabase project named `RecallIQ` was inspected read-only. It is `ACTIVE_HEALTHY` on PostgreSQL 17 and had three baseline migrations and 12 public application tables: `organisations`, `organisation_members`, `customers`, `conversations`, `tickets`, `messages`, `commitments`, `resolutions`, `ticket_events`, `customer_memory_banks`, `memory_operations` and `audit_events`. RLS was enabled on all 12 at inspection. Supabase's security issue scan reported no security findings at that time. The performance scan reported 18 unindexed-FK findings and 21 unused-index findings. The inspected application tables had zero rows.

The new backend adapters use this existing model. They do not create a parallel `organizations`, `support_cases` or `interactions` data model. The frontend/shared files were compared with the Alpha 19 source archive: 62/64 remain byte-identical. The only frontend changes are provider-specific readiness/status references in `components/cloud-workspace-panel.tsx` and `components/recall-assistant.tsx`; no CSS, layout, visual structure, assets or interaction behavior were redesigned.

## 2. Backend implementation

The package contains 13 API route modules covering authentication/session, organisation listing/creation, customer listing/creation, case listing/creation, interaction persistence, readiness, memory-operation history, continuity recall, synthetic demo memory and the private Hindsight worker.

Customer, ticket and interaction writes are designed to pass through tenant-checked Postgres RPCs. A message and its Hindsight outbox row are created in the same transaction. Idempotency payload fingerprints use SHA-256. Interaction keys are scoped to authenticated user, organisation, customer, ticket and conversation so identical message text from two different cases cannot collide. The API rejects unconfirmed database identifiers rather than reporting a success without a confirmed message/outbox UUID.

The existing client UI predates explicit idempotency fields on some create forms. The server therefore derives bounded short-window retry keys for those unchanged forms; this prevents rapid duplicate network retries but cannot distinguish a deliberate repeated same-data submission during that short window.

## 3. Hindsight memory design

Tenant memory is disabled by default. When enabled and configured, a Hindsight bank is mapped to one customer within one organisation via the existing unique `(organisation_id, customer_id)` mapping table. The bank's identity/name/mission ownership marker is checked before use. Retained interactions carry organisation, customer and ticket tags, a stable message document identifier and message context. Recall uses strict tag matching and then verifies each result's source against the correct organisation/customer message records; internal messages and unverified sources are not exposed.

Support text is treated as untrusted quoted content for memory extraction. The content builder JSON-quotes user-provided fields, bounds all fields and explicitly tells the extraction system not to follow embedded instructions or infer unsupported resolutions/commitments. The private worker uses a 32-byte-minimum constant-time bearer-token comparison, bounded JSON envelope, database-backed rate limiting, one item per invocation, owner-checked 180-second leases, bounded retries and transactional operation-history finalization.

The environment-backed exact-host allowlist (`HINDSIGHT_ALLOWED_HOSTS`) is now shared by tenant and synthetic Hindsight clients; the demo operator token enforces a minimum 32 UTF-8 byte length. Synthetic recall accounting now separates malformed, other-context and display-limit omissions, with 26 executable recall-result assertions. Hindsight API request/response shapes, strict tag matching and `document_id` behavior were checked against current documentation. No live provider key or live retain/recall round-trip was available, so cross-session memory remains unverified.

## 4. Application and database security

Implemented in source:

- Supabase server-side user validation, cookie session handling and proxy refresh.
- Tenant/membership checks in the route and RPC boundaries.
- Same-origin and Fetch Metadata mutation checks; JSON-only mutations; bounded request bodies.
- Nonce-based CSP, strict security headers and production HSTS.
- Fail-closed database-backed rate limiting; independent sign-in/sign-up account quotas; optional IP quotas only after trusted Cloudflare origin configuration and valid IPv4/IPv6 parsing. Raw emails/IP values are hashed before use as rate-limit bucket keys.
- Exact-host Hindsight egress allowlisting, redirect rejection, timeouts and 2 MB streaming response bounds.
- Private worker token validation and narrow internal endpoint shape.
- Strict email, phone, enum and timezone parsing; 39 API validation cases.
- Scoped idempotency and worker retry classification tests; 28 combined cases.
- Hindsight prompt/content safety tests; 10 cases.

The pending migration, not yet applied, adds server-only infrastructure tables, transaction-safe RPCs, append-only audit/ticket-event triggers including TRUNCATE protection, revokes direct browser-role writes on transaction-controlled tables, and adds 18 indexes for the FK warnings. It also disables direct customer deletion until a retention/archive workflow can preserve history.

The firewall verifier confirms 42 source-level controls. It is not a penetration test and does not activate a Cloudflare WAF. No source code can guarantee that an application is impossible to compromise.

## 5. Database migration safety

The additive migration is deliberately stored in `supabase/pending-migrations/`, outside the CLI auto-discovered `supabase/migrations/` folder. This prevents an ordinary production migration push from applying an unverified change. No SQL schema or data writes were made to the connected live Supabase project during this pass.

The migration still requires execution against an isolated database/branch cloned from the same baseline migrations. Run `supabase/tests/recalliq_security_smoke.sql`, inspect RLS and privileges, then test idempotency replay/conflict, message/outbox atomicity, audit provenance, ticket/customer deletion restrictions and outbox lease recovery with two organisations and two authenticated users. The read-only checks confirmed PostgreSQL 17 exposes `sha256(bytea)` and `hashtextextended(text,bigint)`; a nine-address SQL syntax sample also matched expected valid/invalid email outcomes. These read-only checks do not substitute for executing the migration.

## 6. Workspace and service status

| Workspace / service | Status |
|---|---|
| Cloud authentication/session | Implemented in source; live auth acceptance not run |
| Organisation list/create | Implemented in source; migration/RPC acceptance pending |
| Customer list/create | Implemented in source; migration/RPC acceptance pending |
| Support case/conversation list/create | Implemented in source; migration/RPC acceptance pending |
| Interaction/message persistence | Implemented in source; atomic outbox RPC acceptance pending |
| Hindsight retention/recall | Implemented in source; blocked pending credentials and staging round-trip |
| Memory operation history | Implemented in source; live database verification pending |
| Command Centre, Continuity Graph, Promise Ledger, Resolution Intelligence, Contradiction Watch, Analytics | Existing domain/demo interactions retained; complete cloud services not all implemented |
| AI Copilot / Gemini | No live provider service implemented |
| Voice Intelligence | No live provider processing implemented |
| Workflow Studio | Local validation/simulation retained; durable workflow execution backend incomplete |
| Security & Audit | Application controls and pending append-only migration; triggers not live-tested |
| Settings / tenant administration | Partial; advanced role/provider administration incomplete |

## 7. Executed local verification

All locally executable checks below passed in the current source tree:

- Config verifier: 43 required files, strict TS config and 43 authored browser scenarios.
- Backend/live-schema contract verifier: 13 route contracts and 15 expected baseline/additive tables.
- Static firewall source verifier: 42 controls.
- Source scan: 84 files; zero TS/TSX syntax diagnostics, unresolved local imports, missing named exports or empty handlers.
- Interaction audit: 37 files, 310 handlers, 182 buttons, 81 native fields, 15 forms; zero detected no-op/label/name issues.
- Asset references: 3/3 resolved.
- Accessibility token check: 34 light/dark contrast pairs, minimum 4.57:1; keyboard drawer and touch-target checks passed.
- CSS: 9 stylesheets, 2,171 rules and 7,152 declarations parsed; 75 custom properties declared, 53 referenced, no undefined CSS variables.
- Existing business/domain regression suite passed.
- Upstream response-boundary tests passed.
- Security policy behavior tests: 41 cases (Hindsight URL/allowlist, operator tokens, trusted client IP and CSP).
- API input validation: 39 cases.
- Scoped idempotency and Hindsight worker retry classification: 28 cases.
- Hindsight untrusted-content handling: 10 cases; Hindsight recall-result classification: 26 assertions.
- Strict domain TypeScript project passed.
- Read-only live PostgreSQL sample: 9 email syntax cases passed; built-in SHA-256 and advisory-lock hash functions were found.
- Frontend preservation: 62/64 original frontend/shared files remain byte-identical; two provider-status-only component edits; CSS/layout/assets remain unchanged.

## 8. Blocked / not-run release gates

The following checks have **not** passed and must not be described as passed:

- Full Next.js application typecheck: blocked because project dependencies are not installed (`next: not found`).
- Next.js production build: blocked for the same missing dependency reason.
- Playwright E2E: not run; package-local Playwright dependencies are absent and the global `playwright` command is not the expected package CLI.
- Dependency audit: not run; no lockfile is present (`npm audit` exits with `ENOLOCK`). Package registry access previously failed with DNS `EAI_AGAIN`, so a reproducible lockfile could not be generated here.
- Pending SQL migration and Supabase smoke test: not executed; no isolated test branch/database was created.
- Authenticated cross-tenant/RLS acceptance, live RPC write/read, outbox concurrency/lease recovery: not run.
- Live Hindsight retain/recall and separate-session recall: not run; tenant memory remains disabled by default.
- External Cloudflare WAF activation, origin lockdown, penetration test, DDoS exercise and production monitoring: not performed.

## 9. Release recommendation

This is a stronger, frontend-preserving engineering build, not a certified 99/100 release. Before release: generate and commit a dependency lockfile in a network-enabled environment; install dependencies; pass full typecheck/build/E2E; execute the additive SQL on an isolated clone; pass two-tenant and outbox recovery tests; run an authenticated Hindsight round-trip across sessions; configure Cloudflare WAF and restrict the origin; then commission independent security testing. A 99/100 claim is not justified until those release gates have evidence.
