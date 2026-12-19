# Cloud Workspace API contract

The existing frontend components and their visual behavior are preserved. API handlers translate the frontend's existing contract to the established RecallIQ database schema.

| Endpoint | Operation | Live database mapping |
|---|---|---|
| `GET /api/auth/session` | Current session | Supabase Auth |
| `POST /api/auth/sign-in` | Password sign-in | Supabase Auth |
| `POST /api/auth/sign-up` | Account creation | Supabase Auth |
| `POST /api/auth/sign-out` | Local session close | Supabase Auth |
| `GET/POST /api/organizations` | List/create organization | `organisation_members`, `organisations`, `recalliq_create_organisation` |
| `GET/POST /api/customers` | List/create customer | `customers.full_name` maps to UI `display_name` |
| `GET/POST /api/cases` | List/create support cases | `tickets` + `conversations` via `recalliq_create_ticket` |
| `POST /api/interactions` | Persist support interaction | `messages` + outbox via `record_recalliq_message` |
| `POST /api/assistant/chat` | Live evidence-grounded assistant | authenticated tenant/case reads + optional source-verified Hindsight customer recall + Gemini GenerateContent + evidence validation + message/outbox RPC |
| `GET /api/memory/operations` | Recent memory operations | `memory_operations` + private outbox status |
| `POST /api/continuity/recall` | Customer memory recall | Hindsight per-customer bank and source-verified `messages` |
| `POST /api/internal/hindsight-worker` | Internal delivery worker | Private `recalliq_hindsight_outbox` |
| `GET /api/cloud/status` | Schema/provider status | `recalliq_cloud_readiness` + server configuration status |

## Contract safety

- List routes require an authenticated user and tenant membership enforced by RLS.
- Mutation routes validate same-origin requests, JSON content type, body bounds, field lengths and UUIDs.
- Organisation creation receives a client idempotency key. The original Alpha 9 customer and case forms do not send one, so the server derives a 30-second operation key for rapid duplicate retries; explicit keys are accepted when supplied. All creation uses transaction-safe database RPCs.
- The API may return `503` when the rate-limit service, Supabase or Hindsight is unavailable. It does not silently fall back to demo records.
- `organizationId` in API payloads maps to database `organisation_id`. `display_name` in API responses maps from `customers.full_name`.


## Live assistant data handling

The browser sends only the selected organisation/customer/ticket/conversation identifiers and the question. The server re-verifies membership and loads records under the authenticated Supabase session. If tenant memory is enabled and configured, it recalls the customer bank and verifies every recalled memory against a non-internal message in the same organisation/customer. If historical recall is disabled or unavailable, the assistant proceeds with current-case evidence only. It then calls the Gemini GenerateContent API with stateless request/response handling, validates source identifiers, and only then invokes `record_recalliq_message`. The question is persisted to `messages` and queued for Hindsight retention; the generated answer and its displayed evidence labels remain in the browser's bounded local chat history, not as a second database message. The response includes `memoryRecallStatus`: `available`, `disabled`, `not_configured`, or `unavailable`.

The assistant does not send attachments to Gemini. Upload and document extraction are not implemented; the existing local preview remains demo-only. A provider or persistence error is shown to the user and never replaced with a deterministic demo answer.
