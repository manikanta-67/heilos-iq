# HEILOS RecallIQ backend architecture

## Architecture rule

The connected RecallIQ database is the source of truth. The application backend adapts the Cloud Workspace contract to the existing schema; it does not create `organizations`, `support_cases`, or `interactions` tables alongside the live `organisations`, `tickets`, and `messages` model.

## Main flow

1. The browser calls the existing `/api/*` contract; no React component or visual design change is required.
2. `proxy.ts` applies a request firewall, nonce-based CSP, request ID and secure response headers.
3. Route handlers validate origin, JSON shape, body limits, IDs and field lengths.
4. `getAuthenticatedContext()` verifies the Supabase identity server-side.
5. Supabase RLS checks organisation membership and role. Sensitive writes use narrowly scoped RPCs that validate role, relationship ownership and idempotency in one transaction.
6. Messages are inserted into the live `messages` table and a separate private `recalliq_hindsight_outbox` row is committed in the same transaction.
7. A bearer-authenticated internal worker claims one lease-owned item using `FOR UPDATE SKIP LOCKED`, retains only eligible non-internal messages in Hindsight, and atomically finalizes the queue plus the existing `memory_operations` history table.
8. Recall is strict-tag scoped to the organisation and customer, then every returned source marker is checked against the live `messages` table before it is returned to the UI.

## Live schema mapping

| Cloud Workspace concept | Existing database source |
|---|---|
| Organization | `organisations` + `organisation_members` |
| Customer display name | `customers.full_name` |
| Support case | `tickets` |
| Conversation context | `conversations` |
| Interaction/message | `messages.body` |
| Customer memory bank mapping | `customer_memory_banks` |
| Memory operation history | `memory_operations` |
| Audit trail | `audit_events` + `ticket_events` |

The UI's American-spelling API fields such as `organizationId` and `display_name` are mapped at the API boundary. They are not database column names.

## Additive support tables

The additive migration creates only `recalliq_api_idempotency`, `recalliq_hindsight_outbox`, and `recalliq_api_rate_limits`, adds `slug` and `timezone` to organisations, and installs restricted RPCs and audit triggers. Review it on a development branch before production.

## Security principles

- User identity is validated with Supabase Auth `getUser()`; an unverified cookie/session object is not used for authorization.
- RLS remains enabled on all tenant tables. Membership and role checks are enforced again in privileged RPCs.
- The outbox, idempotency ledger and rate-limit buckets are inaccessible to browser roles.
- External credentials are server-only and all Hindsight calls are bounded by timeout, response size and allowlisted host configuration.
- A successful database write is not reported as successful memory retention until Hindsight has acknowledged the synchronous retain request.
- The frontend is not redesigned or rewritten to fit the backend.


### Atomic Hindsight delivery finalization

The private worker does not independently update the outbox and operation history. `complete_recalliq_hindsight_outbox` and `fail_recalliq_hindsight_outbox` update the lease-owned queue row and append the corresponding `memory_operations` record in one database transaction. A worker response never reports provider retention as completed unless that database finalization is confirmed.
