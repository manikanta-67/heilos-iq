# RecallIQ database alignment and migration release gate

**Status: application source aligned to the existing schema; additive migration remains unapplied and unverified.**

The connected project `RecallIQ` was inspected read-only. It is PostgreSQL 17 with three baseline migrations and the existing tables `organisations`, `organisation_members`, `customers`, `conversations`, `tickets`, `messages`, `commitments`, `resolutions`, `ticket_events`, `customer_memory_banks`, `memory_operations` and `audit_events`.

Application routes and RPC SQL use this model; the implementation does not add a parallel `organizations`, `support_cases` or `interactions` domain schema. Existing UI concepts are translated at the API boundary:

| Existing database | UI/API concept |
|---|---|
| `organisations` | organizations |
| `organisation_members` | organisation membership |
| `customers.full_name` | customer display name |
| `tickets` | support cases |
| `conversations` | conversation context |
| `messages.body` | support interactions |
| `customer_memory_banks` | one Hindsight bank per organisation/customer |
| `memory_operations` | completed/failed memory-operation history |
| `recalliq_hindsight_outbox` | new reliable memory-delivery queue |

The additive migration is `supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql`. It adds private infrastructure and tenant-checked RPCs; it is intentionally outside the automatic migration directory.

## Safety boundary

- No live database schema or data writes were made during the current coding pass.
- A read-only inspection found RLS enabled on all 12 baseline tables and no security advisor findings at inspection time.
- The pending migration has not been executed; syntax/behavior are not certified by the read-only inspection.
- Run it only on an isolated database or disposable branch cloned from the same three baseline migrations.
- Run `supabase/tests/recalliq_security_smoke.sql`, then two-tenant acceptance tests for RPC permissions, idempotency replay/conflict, message/outbox atomicity, audit triggers and outbox lease recovery.
- Do not apply to production until those tests and review pass.

## Additional live advisor notes

The read-only performance scan reported 18 unindexed foreign-key warnings and 21 unused-index warnings. The pending migration adds support indexes for the foreign keys. Since the inspected tables contained zero rows, unused-index findings are not sufficient evidence to remove existing indexes; reassess after representative workload/query-plan tests.
