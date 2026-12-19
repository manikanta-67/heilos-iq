# Reference-only SQL

Everything in this directory is a schema proposal for a fresh, isolated Supabase project. It is not a deployable migration for the currently connected project named `RecallIQ`.

Do not move these files into `supabase/migrations` or apply them to a database that already contains RecallIQ tables. The active RecallIQ database already has incompatible definitions for several same-named tables, including `customers`, `conversations`, `commitments`, `memory_operations`, and `audit_events`.

The reference schema is retained for engineering review and for future schema reconciliation only. The Next.js API handlers in this archive currently query this reference schema; they are not yet compatible with the active RecallIQ database.
