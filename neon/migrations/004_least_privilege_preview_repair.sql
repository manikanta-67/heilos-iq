-- HEILOS IQ: least-privilege repair for an already-provisioned Neon preview branch.
-- Safe to re-run. No application rows are read, inserted, updated or deleted.
-- Review the intended privileges in README.md before use in any other environment.

alter table public.recalliq_api_idempotency enable row level security;
alter table public.recalliq_api_rate_limits enable row level security;
alter table public.recalliq_hindsight_outbox enable row level security;

drop policy if exists organisations_insert_creator on public.organisations;
drop policy if exists audit_events_insert_org_member on public.audit_events;
drop policy if exists ticket_events_insert_org_member on public.ticket_events;
drop policy if exists customers_delete_org_admin on public.customers;

revoke all on all tables in schema public from public, anonymous, authenticated;
revoke all on all sequences in schema public from public, anonymous, authenticated;

grant usage on schema public to authenticated;
grant select, update on public.organisations to authenticated;
grant select, insert on public.organisation_members to authenticated;
grant select, update on public.customers to authenticated;
grant select, insert, update, delete on public.commitments to authenticated;
grant select on public.conversations, public.tickets, public.messages,
  public.customer_memory_banks, public.memory_operations,
  public.audit_events, public.ticket_events to authenticated;
grant select, insert, update, delete on public.resolutions to authenticated;

revoke all on public.recalliq_api_idempotency, public.recalliq_api_rate_limits,
  public.recalliq_hindsight_outbox from public, anonymous, authenticated;

-- Restore only the intended callable app RPCs. Worker/rate-limit functions
-- remain executable solely by the trusted database owner connection.
revoke all on function public.recalliq_cloud_readiness() from public, anonymous, authenticated;
revoke all on function public.recalliq_create_organisation(text, text, text) from public, anonymous, authenticated;
revoke all on function public.recalliq_create_customer(uuid, text, text, text, text) from public, anonymous, authenticated;
revoke all on function public.recalliq_create_ticket(uuid, uuid, text, text, text, text) from public, anonymous, authenticated;
revoke all on function public.record_recalliq_message(uuid, uuid, uuid, uuid, text, text) from public, anonymous, authenticated;
grant execute on function public.recalliq_cloud_readiness() to authenticated;
grant execute on function public.recalliq_create_organisation(text, text, text) to authenticated;
grant execute on function public.recalliq_create_customer(uuid, text, text, text, text) to authenticated;
grant execute on function public.recalliq_create_ticket(uuid, uuid, text, text, text, text) to authenticated;
grant execute on function public.record_recalliq_message(uuid, uuid, uuid, uuid, text, text) to authenticated;
