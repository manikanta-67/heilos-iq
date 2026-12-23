-- HEILOS IQ Neon Auth tenant RLS and least-privilege browser grants.
-- Run after 001_heilos_iq_core_schema.sql and 002_tenant_rpcs_and_worker_functions.sql.
-- This migration is a source-controlled representation of the verified preview policy boundary.
-- Apply only to a reviewed disposable/staging branch before any production cutover.

-- Enable RLS on all application and internal tables. Internal tables deliberately
-- have no browser policies and no browser grants, so Data API access is denied.
alter table public.organisations enable row level security;
alter table public.organisation_members enable row level security;
alter table public.customers enable row level security;
alter table public.conversations enable row level security;
alter table public.tickets enable row level security;
alter table public.messages enable row level security;
alter table public.commitments enable row level security;
alter table public.resolutions enable row level security;
alter table public.ticket_events enable row level security;
alter table public.customer_memory_banks enable row level security;
alter table public.memory_operations enable row level security;
alter table public.audit_events enable row level security;
alter table public.recalliq_api_idempotency enable row level security;
alter table public.recalliq_api_rate_limits enable row level security;
alter table public.recalliq_hindsight_outbox enable row level security;

-- Reset inherited/public table grants before granting only the operations below.
revoke all on all tables in schema public from public, anonymous, authenticated;
revoke all on all sequences in schema public from public, anonymous, authenticated;
grant usage on schema public to authenticated;

-- Read and edit grants are deliberately narrower than generic CRUD.
-- Create-organisation/customer/ticket/message paths use the atomic RPCs in 002.
grant select, update on public.organisations to authenticated;
grant select, insert on public.organisation_members to authenticated;
grant select, update on public.customers to authenticated;
grant select, insert, update, delete on public.commitments to authenticated;
grant select on public.conversations, public.tickets, public.messages,
  public.customer_memory_banks, public.memory_operations,
  public.audit_events, public.ticket_events to authenticated;
grant select, insert, update, delete on public.resolutions to authenticated;

-- Internal data is never exposed directly through the Data API.
revoke all on public.recalliq_api_idempotency, public.recalliq_api_rate_limits,
  public.recalliq_hindsight_outbox from public, anonymous, authenticated;

-- An organisation is created with its initial owner membership inside one
-- security-definer transaction. Direct organisation inserts are not permitted.
create policy organisations_select_member_or_creator
  on public.organisations for select to authenticated
  using (
    created_by = auth.user_id()::uuid
    or exists (
      select 1 from public.organisation_members m
      where m.organisation_id = organisations.id
        and m.user_id = auth.user_id()::uuid
    )
  );
create policy organisations_update_admin
  on public.organisations for update to authenticated
  using (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = organisations.id
      and m.user_id = auth.user_id()::uuid
      and m.role in ('owner','admin')
  ))
  with check (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = organisations.id
      and m.user_id = auth.user_id()::uuid
      and m.role in ('owner','admin')
  ));

create policy organisation_members_select_self
  on public.organisation_members for select to authenticated
  using (user_id = auth.user_id()::uuid);
create policy organisation_members_insert_initial_owner
  on public.organisation_members for insert to authenticated
  with check (
    user_id = auth.user_id()::uuid and role = 'owner'
    and exists (
      select 1 from public.organisations o
      where o.id = organisation_members.organisation_id
        and o.created_by = auth.user_id()::uuid
    )
  );

-- Customers are readable by all members and editable by owner/admin/agent.
-- Creation uses recalliq_create_customer(); deletion is intentionally disabled
-- until a history-safe archive/retention path exists.
create policy customers_select_org_member
  on public.customers for select to authenticated
  using (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = customers.organisation_id
      and m.user_id = auth.user_id()::uuid
  ));
create policy customers_insert_org_editor
  on public.customers for insert to authenticated
  with check (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = customers.organisation_id
      and m.user_id = auth.user_id()::uuid
      and m.role in ('owner','admin','agent')
  ));
create policy customers_update_org_editor
  on public.customers for update to authenticated
  using (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = customers.organisation_id
      and m.user_id = auth.user_id()::uuid
      and m.role in ('owner','admin','agent')
  ))
  with check (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = customers.organisation_id
      and m.user_id = auth.user_id()::uuid
      and m.role in ('owner','admin','agent')
  ));

-- Membership-scoped CRUD for the operational entities whose direct edits are
-- intentionally supported. Create-ticket and message delivery still use RPCs.
do $policies$
declare t text;
begin
  foreach t in array array[
    'conversations','tickets','messages','commitments','resolutions','customer_memory_banks'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (exists (select 1 from public.organisation_members m where m.organisation_id = %I.organisation_id and m.user_id = auth.user_id()::uuid))',
      t || '_select_org_member', t, t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.organisation_members m where m.organisation_id = %I.organisation_id and m.user_id = auth.user_id()::uuid and m.role in (''owner'',''admin'',''agent'')))',
      t || '_insert_org_editor', t, t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (exists (select 1 from public.organisation_members m where m.organisation_id = %I.organisation_id and m.user_id = auth.user_id()::uuid and m.role in (''owner'',''admin'',''agent''))) with check (exists (select 1 from public.organisation_members m where m.organisation_id = %I.organisation_id and m.user_id = auth.user_id()::uuid and m.role in (''owner'',''admin'',''agent'')))',
      t || '_update_org_editor', t, t, t
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.organisation_members m where m.organisation_id = %I.organisation_id and m.user_id = auth.user_id()::uuid and m.role in (''owner'',''admin'')))',
      t || '_delete_org_admin', t, t
    );
  end loop;
end
$policies$;

-- Audit and ticket events are append-only server records. Authenticated users
-- may read their tenant's history but cannot forge or rewrite event rows.
create policy ticket_events_select_org_member
  on public.ticket_events for select to authenticated
  using (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = ticket_events.organisation_id
      and m.user_id = auth.user_id()::uuid
  ));
create policy memory_operations_select_org_member
  on public.memory_operations for select to authenticated
  using (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = memory_operations.organisation_id
      and m.user_id = auth.user_id()::uuid
  ));
create policy memory_operations_insert_org_member
  on public.memory_operations for insert to authenticated
  with check (
    (actor_user_id is null or actor_user_id = auth.user_id()::uuid)
    and exists (
      select 1 from public.organisation_members m
      where m.organisation_id = memory_operations.organisation_id
        and m.user_id = auth.user_id()::uuid
    )
  );
create policy audit_events_select_org_member
  on public.audit_events for select to authenticated
  using (exists (
    select 1 from public.organisation_members m
    where m.organisation_id = audit_events.organisation_id
      and m.user_id = auth.user_id()::uuid
  ));
