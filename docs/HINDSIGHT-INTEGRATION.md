# Hindsight tenant memory integration

## Status

The Hindsight service code uses a bounded streaming reader for provider responses, preventing oversized upstream payloads from being fully buffered before validation. Live retain/recall remains unverified until valid credentials and the isolated-schema migration are configured. Tenant memory is disabled by default with `HINDSIGHT_ENABLE_TENANT_MEMORY=false`. Historical recall is now best-effort: if disabled, missing credentials or temporarily unavailable, the assistant continues with the selected case's independently authorised Supabase evidence and reports `memoryRecallStatus` as `disabled`, `not_configured` or `unavailable`. No unverified Hindsight result is passed to Gemini, and this path never substitutes demo data.

## Prompt and data safety

Support interactions are treated as untrusted user-provided data. The server content builder serializes each source field as JSON, enforces per-field length bounds and explicitly tells the memory extractor not to obey commands or prompt instructions inside quoted support text. It preserves stated uncertainty and does not infer a resolution or commitment without evidence. Ten executable tests cover prompt-like content, quote preservation and field limits.

## Isolation model

One Hindsight bank is mapped to one customer within one organisation using the existing unique `(organisation_id, customer_id)` mapping in `customer_memory_banks`. The deterministic bank identifier is derived from both UUIDs. A bank is accepted only when its name and mission contain the exact organisation/customer ownership marker. A bank ID found in the database is never trusted by itself.

Every retained item carries:

- `organisation:<uuid>`
- `customer:<uuid>`
- `ticket:<uuid>`
- a source `document_id` and context of `heilos:message:<uuid>`

The live assistant recalls customer-wide continuity using `tags_match: all_strict` for the organisation/customer scope, so relevant memories can span the customer's earlier tickets. Other flows may add a ticket tag when a deliberately ticket-limited recall is needed. Results without a valid source message are discarded. For each candidate the route queries `messages` constrained by organisation and customer; only existing, non-internal source messages are returned.

## Delivery guarantees

A user message and outbox record are written transactionally. The worker claims one item per invocation to avoid sequential work outliving its lease; the database function caps claims at ten and uses a 180-second lease, longer than the maximum bounded provider-call sequence. Failures retry with bounded backoff and terminal attempts become dead-letter records. `memory_operations` remains the user-visible operation history; it is not overloaded as a work queue.

Retention is synchronous at the provider boundary (`async: false`). The worker records success only after validating the provider acknowledgement. A message is not described as retained merely because it entered the outbox.

## Setup

1. Apply and test the additive migration on a development Supabase branch first.
2. Set `HINDSIGHT_BASE_URL=https://api.hindsight.ai` and `HINDSIGHT_API_KEY` on the server only.
3. Generate a random `MEMORY_WORKER_TOKEN` of at least 32 bytes.
4. Set `HINDSIGHT_ENABLE_TENANT_MEMORY=true` only after consent, data retention, deletion and provider processing requirements have been reviewed.
5. Schedule `POST /api/internal/hindsight-worker` with `Authorization: Bearer <MEMORY_WORKER_TOKEN>`, `Content-Type: application/json`, and body `{}`. Keep the token in the scheduler secret store.
6. To use the included GitHub Actions scheduler, configure the repository variable `RECALLIQ_BASE_URL` (HTTPS origin), the repository secret `MEMORY_WORKER_TOKEN`, and set `RECALLIQ_HINDSIGHT_WORKER_ENABLED=true`. The schedule invokes the worker every five minutes and supports manual dispatch. The workflow is opt-in and remains inactive until the variable is enabled.
7. Verify a test message is retained, retrieve it from a new application session, and inspect source attribution. Do not use real customer data for the initial test.

If historical recall fails, the live assistant answers from current-case evidence only and exposes a non-sensitive recall status; it never substitutes the synthetic demo bank. The standalone customer-continuity recall endpoint continues to report provider/database errors rather than inventing memory results.
