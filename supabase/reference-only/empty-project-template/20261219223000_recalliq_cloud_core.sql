-- HEILOS RecallIQ cloud core, version 1.
-- REFERENCE ONLY: intended for a completely empty, isolated Supabase project.
-- DO NOT move this file into supabase/migrations or apply it to the connected RecallIQ project.
-- The active RecallIQ database has incompatible existing tables; see BLOCKING-SUPABASE-SCHEMA-MISMATCH.md.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

create table if not exists private.schema_versions (
  version text primary key,
  applied_at timestamptz not null default now(),
  description text not null
);

create table if not exists private.rate_limit_buckets (
  bucket_key text not null,
  window_start timestamptz not null,
  request_count integer not null check (request_count >= 0),
  primary key (bucket_key, window_start)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  slug text not null unique check (length(slug) between 2 and 80),
  timezone text not null default 'UTC' check (length(timezone) between 1 and 80),
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (length(idempotency_key) between 16 and 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, idempotency_key),
  unique (id, created_by)
);

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index if not exists organization_members_user_idx on public.organization_members(user_id, organization_id);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 160),
  email text check (email is null or length(email) <= 320),
  phone text check (phone is null or length(phone) <= 48),
  owner_id uuid references auth.users(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index if not exists customers_org_created_idx on public.customers(organization_id, created_at desc) where archived_at is null;
create index if not exists customers_org_name_idx on public.customers(organization_id, lower(display_name));

create table if not exists public.support_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  ticket_ref text not null,
  subject text not null check (length(trim(subject)) between 3 and 240),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  channel text not null default 'email' check (channel in ('email', 'chat', 'phone', 'web', 'other')),
  idempotency_key text not null check (length(idempotency_key) between 16 and 128),
  status text not null default 'open' check (status in ('open', 'pending', 'resolved', 'closed')),
  owner_id uuid references auth.users(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, ticket_ref),
  unique (organization_id, idempotency_key),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict
);
create index if not exists support_cases_org_updated_idx on public.support_cases(organization_id, updated_at desc);
create index if not exists support_cases_org_customer_idx on public.support_cases(organization_id, customer_id, created_at desc);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  case_id uuid not null,
  channel text not null default 'email',
  status text not null default 'open' check (status in ('open', 'pending', 'closed')),
  assigned_to uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete cascade
);
create index if not exists conversations_org_updated_idx on public.conversations(organization_id, updated_at desc);

create table if not exists public.interactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  case_id uuid not null,
  conversation_id uuid not null,
  actor_id uuid references auth.users(id),
  message text not null check (length(trim(message)) between 1 and 12000),
  occurred_at timestamptz not null default now(),
  idempotency_key text not null check (length(idempotency_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, idempotency_key),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete restrict,
  foreign key (organization_id, conversation_id) references public.conversations(organization_id, id) on delete restrict
);
create index if not exists interactions_customer_time_idx on public.interactions(organization_id, customer_id, occurred_at desc);
create index if not exists interactions_case_time_idx on public.interactions(organization_id, case_id, occurred_at desc);

create table if not exists public.commitments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  case_id uuid,
  title text not null check (length(trim(title)) between 1 and 500),
  owner_id uuid references auth.users(id),
  due_at timestamptz,
  status text not null default 'open' check (status in ('proposed', 'open', 'in_progress', 'completed', 'cancelled', 'overdue')),
  created_by uuid not null references auth.users(id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete restrict
);
create index if not exists commitments_org_due_idx on public.commitments(organization_id, due_at) where status in ('open', 'in_progress', 'overdue');

create table if not exists public.evidence_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  case_id uuid,
  commitment_id uuid,
  source_type text not null check (length(source_type) between 1 and 80),
  source_record_id uuid,
  description text not null check (length(trim(description)) between 1 and 2000),
  evidence_url text,
  verified boolean not null default false,
  recorded_by uuid references auth.users(id),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete restrict,
  foreign key (organization_id, commitment_id) references public.commitments(organization_id, id) on delete restrict
);
create index if not exists evidence_records_org_case_idx on public.evidence_records(organization_id, case_id, recorded_at desc);

create table if not exists public.resolution_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  case_id uuid not null,
  outcome text not null check (length(trim(outcome)) between 1 and 2000),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'pending_review', 'verified', 'rejected')),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete restrict
);

create table if not exists public.contradictions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  case_id uuid,
  left_evidence_id uuid,
  right_evidence_id uuid,
  rationale text not null check (length(trim(rationale)) between 1 and 3000),
  status text not null default 'needs_review' check (status in ('needs_review', 'confirmed', 'dismissed', 'resolved')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete restrict,
  foreign key (organization_id, left_evidence_id) references public.evidence_records(organization_id, id) on delete restrict,
  foreign key (organization_id, right_evidence_id) references public.evidence_records(organization_id, id) on delete restrict
);

create index if not exists resolution_records_org_case_idx on public.resolution_records(organization_id, case_id, created_at desc);

create table if not exists public.workflow_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 160),
  definition jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create index if not exists contradictions_org_customer_created_idx on public.contradictions(organization_id, customer_id, created_at desc);

create table if not exists public.workflow_executions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_id uuid not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  error_code text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, workflow_id) references public.workflow_definitions(organization_id, id) on delete cascade
);

create index if not exists workflow_definitions_org_updated_idx on public.workflow_definitions(organization_id, updated_at desc);
create index if not exists workflow_executions_org_created_idx on public.workflow_executions(organization_id, created_at desc);

create table if not exists public.voice_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid,
  case_id uuid,
  provider text not null default 'browser-preview',
  status text not null default 'preview' check (status in ('queued', 'processing', 'completed', 'failed', 'preview')),
  transcript text,
  recording_object_path text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict,
  foreign key (organization_id, case_id) references public.support_cases(organization_id, id) on delete restrict
);

create index if not exists voice_sessions_org_created_idx on public.voice_sessions(organization_id, created_at desc);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_type text not null check (length(event_type) between 1 and 100),
  entity_type text,
  entity_id uuid,
  occurred_at timestamptz not null default now(),
  attributes jsonb not null default '{}'::jsonb
);
create index if not exists analytics_events_org_time_idx on public.analytics_events(organization_id, occurred_at desc);

create table if not exists public.memory_operations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  operation_type text not null check (operation_type in ('retain', 'update', 'delete')),
  source_type text not null,
  source_record_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'succeeded', 'failed', 'dead_letter')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz not null default now(),
  lease_owner text,
  lease_expires_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (organization_id, operation_type, source_type, source_record_id)
);
create index if not exists memory_operations_queue_idx on public.memory_operations(status, next_attempt_at, created_at) where status in ('pending', 'failed', 'processing');
create index if not exists memory_operations_org_idx on public.memory_operations(organization_id, created_at desc);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists audit_events_org_time_idx on public.audit_events(organization_id, occurred_at desc);

create or replace function private.is_org_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = target_organization_id and m.user_id = auth.uid()
  );
$$;

create or replace function private.has_org_role(target_organization_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = target_organization_id
      and m.user_id = auth.uid()
      and m.role = any(allowed_roles)
  );
$$;

create or replace function private.is_org_user(target_organization_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_user_id is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = target_organization_id and m.user_id = target_user_id
  );
$$;
revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.has_org_role(uuid, text[]) from public, anon;
revoke all on function private.is_org_user(uuid, uuid) from public, anon;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_org_role(uuid, text[]) to authenticated;
grant execute on function private.is_org_user(uuid, uuid) to authenticated;

create or replace function public.create_organization(p_name text, p_timezone text, p_idempotency_key text)
returns table(organization_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  existing_id uuid;
  new_id uuid;
  clean_name text := trim(coalesce(p_name, ''));
  clean_timezone text := trim(coalesce(p_timezone, 'UTC'));
  base_slug text;
begin
  if actor is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if length(clean_name) < 2 or length(clean_name) > 120 then raise exception 'invalid_organization_name' using errcode = '22023'; end if;
  if length(coalesce(p_idempotency_key, '')) not between 16 and 128 then raise exception 'invalid_idempotency_key' using errcode = '22023'; end if;
  if length(clean_timezone) < 1 or length(clean_timezone) > 80 or not exists (select 1 from pg_catalog.pg_timezone_names where name = clean_timezone) then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;

  select o.id into existing_id
  from public.organizations o
  where o.created_by = actor and o.idempotency_key = p_idempotency_key
    and o.name = clean_name and o.timezone = clean_timezone;
  if existing_id is not null then
    return query select existing_id;
    return;
  end if;
  if exists (select 1 from public.organizations o where o.created_by = actor and o.idempotency_key = p_idempotency_key) then
    raise exception 'idempotency_conflict' using errcode = '23505';
  end if;

  base_slug := trim(both '-' from regexp_replace(lower(clean_name), '[^a-z0-9]+', '-', 'g'));
  base_slug := left(coalesce(nullif(base_slug, ''), 'organization'), 56);
  new_id := gen_random_uuid();

  insert into public.organizations(id, name, slug, timezone, created_by, idempotency_key)
  values (new_id, clean_name, base_slug || '-' || left(replace(new_id::text, '-', ''), 8), clean_timezone, actor, p_idempotency_key);

  insert into public.organization_members(organization_id, user_id, role)
  values (new_id, actor, 'owner');

  return query select new_id;
end;
$$;
revoke all on function public.create_organization(text, text, text) from public, anon;
grant execute on function public.create_organization(text, text, text) to authenticated;

create or replace function public.create_support_case(
  p_organization_id uuid,
  p_customer_id uuid,
  p_subject text,
  p_priority text,
  p_channel text,
  p_idempotency_key text
)
returns table(ticket_id uuid, conversation_id uuid, ticket_ref text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  case_id uuid := gen_random_uuid();
  conversation_key uuid := gen_random_uuid();
  ref_value text := 'RI-' || upper(left(replace(case_id::text, '-', ''), 10));
  clean_subject text := trim(coalesce(p_subject, ''));
  existing_case public.support_cases%rowtype;
  existing_conversation uuid;
begin
  if actor is null or not private.has_org_role(p_organization_id, array['owner','admin','member']) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if length(clean_subject) < 3 or length(clean_subject) > 240 then raise exception 'invalid_subject' using errcode = '22023'; end if;
  if p_priority is null or p_priority not in ('low', 'normal', 'high', 'urgent') then raise exception 'invalid_priority' using errcode = '22023'; end if;
  if p_channel is null or p_channel not in ('email', 'chat', 'phone', 'web', 'other') then raise exception 'invalid_channel' using errcode = '22023'; end if;
  if length(coalesce(p_idempotency_key, '')) not between 16 and 128 then raise exception 'invalid_idempotency_key' using errcode = '22023'; end if;
  if not exists (select 1 from public.customers c where c.organization_id = p_organization_id and c.id = p_customer_id and c.archived_at is null) then raise exception 'customer_not_found' using errcode = 'P0002'; end if;

  select c.* into existing_case from public.support_cases c
  where c.organization_id = p_organization_id and c.idempotency_key = p_idempotency_key;
  if existing_case.id is not null then
    if existing_case.customer_id <> p_customer_id or existing_case.subject <> clean_subject or existing_case.priority <> p_priority or existing_case.channel <> p_channel then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    select v.id into existing_conversation from public.conversations v
    where v.organization_id = p_organization_id and v.case_id = existing_case.id;
    if existing_conversation is null then raise exception 'case_conversation_missing' using errcode = 'P0002'; end if;
    return query select existing_case.id, existing_conversation, existing_case.ticket_ref;
    return;
  end if;

  insert into public.support_cases(id, organization_id, customer_id, ticket_ref, subject, priority, channel, idempotency_key, created_by, owner_id)
  values (case_id, p_organization_id, p_customer_id, ref_value, clean_subject, p_priority, p_channel, p_idempotency_key, actor, actor);
  insert into public.conversations(id, organization_id, customer_id, case_id, channel, assigned_to)
  values (conversation_key, p_organization_id, p_customer_id, case_id, p_channel, actor);

  return query select case_id, conversation_key, ref_value;
end;
$$;
revoke all on function public.create_support_case(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.create_support_case(uuid, uuid, text, text, text, text) to authenticated;

create or replace function public.record_interaction(
  p_organization_id uuid,
  p_customer_id uuid,
  p_ticket_id uuid,
  p_conversation_id uuid,
  p_message text,
  p_idempotency_key text
)
returns table(interaction_id uuid, memory_operation_id uuid, already_recorded boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  existing public.interactions%rowtype;
  inserted_id uuid;
  operation_id uuid;
  clean_message text := trim(coalesce(p_message, ''));
begin
  if actor is null or not private.has_org_role(p_organization_id, array['owner','admin','member']) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if length(clean_message) < 1 or length(clean_message) > 12000 then raise exception 'invalid_message' using errcode = '22023'; end if;
  if length(coalesce(p_idempotency_key, '')) not between 16 and 128 then raise exception 'invalid_idempotency_key' using errcode = '22023'; end if;
  if not exists (
    select 1 from public.support_cases c
    where c.id = p_ticket_id and c.organization_id = p_organization_id and c.customer_id = p_customer_id
  ) or not exists (
    select 1 from public.conversations v
    where v.id = p_conversation_id and v.organization_id = p_organization_id and v.customer_id = p_customer_id and v.case_id = p_ticket_id
  ) then raise exception 'case_conversation_mismatch' using errcode = '23503'; end if;

  select i.* into existing from public.interactions i
  where i.organization_id = p_organization_id and i.idempotency_key = p_idempotency_key;
  if existing.id is not null then
    if existing.customer_id <> p_customer_id or existing.case_id <> p_ticket_id or existing.conversation_id <> p_conversation_id or existing.message <> clean_message then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    select m.id into operation_id from public.memory_operations m
    where m.organization_id = p_organization_id and m.source_type = 'interaction' and m.source_record_id = existing.id and m.operation_type = 'retain';
    return query select existing.id, operation_id, true;
    return;
  end if;

  insert into public.interactions(organization_id, customer_id, case_id, conversation_id, actor_id, message, idempotency_key)
  values (p_organization_id, p_customer_id, p_ticket_id, p_conversation_id, actor, clean_message, p_idempotency_key)
  returning id into inserted_id;

  insert into public.memory_operations(organization_id, operation_type, source_type, source_record_id)
  values (p_organization_id, 'retain', 'interaction', inserted_id)
  on conflict (organization_id, operation_type, source_type, source_record_id) do update set organization_id = excluded.organization_id
  returning id into operation_id;

  return query select inserted_id, operation_id, false;
end;
$$;
revoke all on function public.record_interaction(uuid, uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.record_interaction(uuid, uuid, uuid, uuid, text, text) to authenticated;

create or replace function public.claim_memory_operations(p_limit integer, p_worker_id text)
returns setof public.memory_operations
language plpgsql
security definer
set search_path = ''
as $$
begin
  if length(coalesce(p_worker_id, '')) < 8 or length(p_worker_id) > 120 then raise exception 'invalid_worker_id' using errcode = '22023'; end if;
  return query
  with candidates as (
    select m.id
    from public.memory_operations m
    where (
      (m.status in ('pending', 'failed') and m.next_attempt_at <= now())
      or (m.status = 'processing' and m.lease_expires_at < now())
    )
    order by m.next_attempt_at asc, m.created_at asc
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 5), 20))
  )
  update public.memory_operations m
  set status = 'processing',
      attempt_count = m.attempt_count + 1,
      lease_owner = p_worker_id,
      lease_expires_at = now() + interval '10 minutes',
      last_error_code = null
  from candidates c
  where m.id = c.id
  returning m.*;
end;
$$;
revoke all on function public.claim_memory_operations(integer, text) from public, anon, authenticated;
grant execute on function public.claim_memory_operations(integer, text) to service_role;

create or replace function public.consume_rate_limit(p_key text, p_maximum integer, p_window_seconds integer)
returns table(allowed boolean, remaining integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  now_value timestamptz := clock_timestamp();
  safe_window integer := greatest(1, least(coalesce(p_window_seconds, 60), 86400));
  safe_max integer := greatest(1, least(coalesce(p_maximum, 10), 1000));
  start_value timestamptz;
  count_value integer;
begin
  if length(coalesce(p_key, '')) <> 64 or p_key !~ '^[a-f0-9]{64}$' then raise exception 'invalid_rate_key' using errcode = '22023'; end if;
  if mod(floor(extract(epoch from now_value))::bigint, 600) = 0 then
    delete from private.rate_limit_buckets where window_start < now_value - interval '7 days';
  end if;
  start_value := to_timestamp(floor(extract(epoch from now_value) / safe_window) * safe_window);
  insert into private.rate_limit_buckets(bucket_key, window_start, request_count)
  values (p_key, start_value, 1)
  on conflict (bucket_key, window_start)
  do update set request_count = private.rate_limit_buckets.request_count + 1
  returning request_count into count_value;
  return query select count_value <= safe_max, greatest(0, safe_max - count_value);
end;
$$;
revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

create or replace function public.cloud_readiness()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  required_tables text[] := array['profiles','organizations','organization_members','customers','support_cases','conversations','interactions','commitments','evidence_records','resolution_records','contradictions','workflow_definitions','workflow_executions','voice_sessions','analytics_events','memory_operations','audit_events'];
  table_map jsonb := '{}'::jsonb;
  rls_map jsonb := '{}'::jsonb;
  table_name text;
  exists_value boolean;
  rls_value boolean;
  current_version text;
  schema_ready boolean := true;
  rls_ready boolean := true;
  functions_ready boolean := false;
  function_map jsonb;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  foreach table_name in array required_tables loop
    select c.oid is not null, coalesce(c.relrowsecurity, false)
      into exists_value, rls_value
    from (select to_regclass('public.' || table_name) as oid) x
    left join pg_catalog.pg_class c on c.oid = x.oid;
    table_map := table_map || jsonb_build_object(table_name, exists_value);
    rls_map := rls_map || jsonb_build_object(table_name, rls_value);
    schema_ready := schema_ready and exists_value;
    rls_ready := rls_ready and exists_value and rls_value;
  end loop;
  function_map := jsonb_build_object(
    'create_organization', to_regprocedure('public.create_organization(text,text,text)') is not null,
    'create_support_case', to_regprocedure('public.create_support_case(uuid,uuid,text,text,text,text)') is not null,
    'record_interaction', to_regprocedure('public.record_interaction(uuid,uuid,uuid,uuid,text,text)') is not null,
    'claim_memory_operations', to_regprocedure('public.claim_memory_operations(integer,text)') is not null,
    'consume_rate_limit', to_regprocedure('public.consume_rate_limit(text,integer,integer)') is not null
  );
  select coalesce(bool_and(value::boolean), false) into functions_ready from jsonb_each_text(function_map);
  select max(version) into current_version from private.schema_versions;
  return jsonb_build_object(
    'schemaReady', schema_ready and functions_ready,
    'rlsReady', rls_ready,
    'schemaProbeAvailable', true,
    'schemaVersion', current_version,
    'tables', table_map,
    'rowLevelSecurity', rls_map,
    'functions', function_map
  );
end;
$$;
revoke all on function public.cloud_readiness() from public, anon;
grant execute on function public.cloud_readiness() to authenticated;

create or replace function private.write_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  target_org uuid;
  target_id uuid;
  action_name text;
begin
  if tg_op = 'DELETE' then row_data := to_jsonb(old); else row_data := to_jsonb(new); end if;
  target_org := nullif(row_data->>'organization_id', '')::uuid;
  if target_org is null and tg_table_name = 'organizations' then target_org := nullif(row_data->>'id', '')::uuid; end if;
  target_id := nullif(row_data->>'id', '')::uuid;
  action_name := lower(tg_op);
  if target_org is not null and exists (select 1 from public.organizations o where o.id = target_org) then
    insert into public.audit_events(organization_id, actor_id, action, entity_type, entity_id, metadata)
    values (target_org, auth.uid(), action_name, tg_table_name, target_id, jsonb_build_object('recorded_at', now()));
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function private.write_audit_event() from public, anon, authenticated;

-- Audit event writes are trigger-only; users cannot rewrite audit history.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['organizations','organization_members','customers','support_cases','conversations','interactions','commitments','evidence_records','resolution_records','contradictions','workflow_definitions','workflow_executions','voice_sessions','memory_operations'] loop
    execute format('drop trigger if exists %I_audit on public.%I', table_name, table_name);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function private.write_audit_event()', table_name, table_name);
  end loop;
end;
$$;

-- Prevent tenant reassignment and primary-key mutation even for callers that
-- possess broad table-level UPDATE grants. Related records remain tenant-bound.
create or replace function private.prevent_tenant_reassignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if to_jsonb(new)->>'organization_id' is distinct from to_jsonb(old)->>'organization_id' then
    raise exception 'tenant_reassignment_forbidden' using errcode = '42501';
  end if;
  if to_jsonb(new)->>'id' is distinct from to_jsonb(old)->>'id' then
    raise exception 'primary_key_mutation_forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_tenant_reassignment() from public, anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['organization_members','customers','support_cases','conversations','interactions','commitments','evidence_records','resolution_records','contradictions','workflow_definitions','workflow_executions','voice_sessions','analytics_events','memory_operations','audit_events'] loop
    execute format('drop trigger if exists %I_tenant_guard on public.%I', table_name, table_name);
    execute format('create trigger %I_tenant_guard before update on public.%I for each row execute function private.prevent_tenant_reassignment()', table_name, table_name);
  end loop;
end;
$$;

-- Keep update timestamps server-authored and consistent across domain tables.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['profiles','organizations','customers','support_cases','conversations','commitments','resolution_records','contradictions','workflow_definitions','voice_sessions'] loop
    execute format('drop trigger if exists %I_updated_at on public.%I', table_name, table_name);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function private.set_updated_at()', table_name, table_name);
  end loop;
end;
$$;

-- Profile bootstrap for Supabase Auth users.
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute function private.handle_new_auth_user();

-- RLS on every public application table.
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.customers enable row level security;
alter table public.support_cases enable row level security;
alter table public.conversations enable row level security;
alter table public.interactions enable row level security;
alter table public.commitments enable row level security;
alter table public.evidence_records enable row level security;
alter table public.resolution_records enable row level security;
alter table public.contradictions enable row level security;
alter table public.workflow_definitions enable row level security;
alter table public.workflow_executions enable row level security;
alter table public.voice_sessions enable row level security;
alter table public.analytics_events enable row level security;
alter table public.memory_operations enable row level security;
alter table public.audit_events enable row level security;

-- Remove ambient access inherited from projects with permissive default grants.
revoke all on public.profiles, public.organizations, public.organization_members, public.customers,
  public.support_cases, public.conversations, public.interactions, public.commitments,
  public.evidence_records, public.resolution_records, public.contradictions,
  public.workflow_definitions, public.workflow_executions, public.voice_sessions,
  public.analytics_events, public.memory_operations, public.audit_events
from public, anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select on public.organizations, public.organization_members to authenticated;
grant select, insert on public.customers to authenticated;
grant select on public.support_cases, public.conversations, public.commitments, public.evidence_records,
  public.resolution_records, public.contradictions, public.workflow_definitions, public.workflow_executions,
  public.voice_sessions, public.analytics_events, public.interactions, public.memory_operations,
  public.audit_events to authenticated;
-- Mutations that do not yet have a validated application service remain unavailable
-- to browser roles. Cases/conversations are created only through the atomic RPC.
revoke insert, update, delete on public.support_cases, public.conversations from authenticated;
revoke insert, update, delete on public.commitments, public.evidence_records, public.resolution_records,
  public.contradictions, public.workflow_definitions, public.workflow_executions,
  public.voice_sessions, public.analytics_events from authenticated;
revoke update, delete on public.customers from authenticated;

-- Profile: users can read and update only their own profile.
drop policy if exists profiles_self_select on public.profiles;
create policy profiles_self_select on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Organization membership and administration.
drop policy if exists organizations_member_select on public.organizations;
create policy organizations_member_select on public.organizations for select to authenticated using ((select private.is_org_member(id)));
drop policy if exists organizations_admin_update on public.organizations;
create policy organizations_admin_update on public.organizations for update to authenticated using ((select private.has_org_role(id, array['owner','admin']))) with check ((select private.has_org_role(id, array['owner','admin'])));
drop policy if exists organizations_owner_delete on public.organizations;
create policy organizations_owner_delete on public.organizations for delete to authenticated using ((select private.has_org_role(id, array['owner'])));

drop policy if exists organization_members_member_select on public.organization_members;
create policy organization_members_member_select on public.organization_members for select to authenticated using ((select private.is_org_member(organization_id)));
drop policy if exists organization_members_admin_update on public.organization_members;
create policy organization_members_admin_update on public.organization_members for update to authenticated using ((select private.has_org_role(organization_id, array['owner','admin']))) with check ((select private.has_org_role(organization_id, array['owner','admin'])));
drop policy if exists organization_members_admin_delete on public.organization_members;
create policy organization_members_admin_delete on public.organization_members for delete to authenticated using ((select private.has_org_role(organization_id, array['owner'])));

-- Customer ownership must reference a real member of the same tenant.
drop policy if exists customers_owner_scope on public.customers;
create policy customers_owner_scope on public.customers as restrictive for insert to authenticated
with check (owner_id is null or (select private.is_org_user(organization_id, owner_id)));

-- Tenant members can read. Only non-viewer roles can mutate tenant records.
-- RLS remains authoritative even when callers bypass the application UI.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['customers','support_cases','conversations','commitments','evidence_records','resolution_records','contradictions','workflow_definitions','workflow_executions','voice_sessions'] loop
    execute format('drop policy if exists %I_member_all on public.%I', table_name, table_name);
    execute format('drop policy if exists %I_member_select on public.%I', table_name, table_name);
    execute format('drop policy if exists %I_writer_insert on public.%I', table_name, table_name);
    execute format('drop policy if exists %I_writer_update on public.%I', table_name, table_name);
    execute format('drop policy if exists %I_writer_delete on public.%I', table_name, table_name);
    execute format('create policy %I_member_select on public.%I for select to authenticated using ((select private.is_org_member(organization_id)))', table_name, table_name);
    execute format('create policy %I_writer_insert on public.%I for insert to authenticated with check ((select private.has_org_role(organization_id, array[''owner'',''admin'',''member''])))', table_name, table_name);
    execute format('create policy %I_writer_update on public.%I for update to authenticated using ((select private.has_org_role(organization_id, array[''owner'',''admin'',''member'']))) with check ((select private.has_org_role(organization_id, array[''owner'',''admin'',''member''])))', table_name, table_name);
    execute format('create policy %I_writer_delete on public.%I for delete to authenticated using ((select private.has_org_role(organization_id, array[''owner'',''admin'',''member''])))', table_name, table_name);
  end loop;
end;
$$;

-- Interactions are immutable from the application; only the validated RPC writes them.
drop policy if exists interactions_member_select on public.interactions;
create policy interactions_member_select on public.interactions for select to authenticated using ((select private.is_org_member(organization_id)));

-- Queue and audit tables are read-only to tenant users.
drop policy if exists memory_operations_member_select on public.memory_operations;
create policy memory_operations_member_select on public.memory_operations for select to authenticated using ((select private.is_org_member(organization_id)));
drop policy if exists audit_events_member_select on public.audit_events;
create policy audit_events_member_select on public.audit_events for select to authenticated using ((select private.is_org_member(organization_id)));

grant all on public.profiles, public.organizations, public.organization_members, public.customers,
  public.support_cases, public.conversations, public.interactions, public.commitments,
  public.evidence_records, public.resolution_records, public.contradictions,
  public.workflow_definitions, public.workflow_executions, public.voice_sessions,
  public.analytics_events, public.memory_operations, public.audit_events to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select, insert, update, delete on private.rate_limit_buckets to service_role;
grant select on private.schema_versions to service_role;

insert into private.schema_versions(version, description)
values ('20261219223000', 'RecallIQ cloud core: tenant model, RLS, audit, interaction outbox and worker controls')
on conflict (version) do nothing;
