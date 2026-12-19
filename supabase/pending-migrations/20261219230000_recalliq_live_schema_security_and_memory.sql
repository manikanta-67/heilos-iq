-- HEILOS RecallIQ: additive extension for the existing RecallIQ schema.
-- This migration deliberately preserves organisations/customers/tickets/messages.
-- Review and test on a development branch before production application.

begin;

-- Persist organisation timezone without replacing the existing organisation model.
alter table public.organisations
  add column if not exists timezone text not null default 'UTC';
alter table public.organisations add column if not exists slug text;
update public.organisations
   set slug = coalesce(nullif(trim(both '-' from lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'))), ''), 'organisation')
              || '-' || left(replace(id::text, '-', ''), 8)
 where slug is null;
alter table public.organisations alter column slug set not null;
-- Preserve compatibility with the existing create_organisation_with_owner(text) RPC.
alter table public.organisations alter column slug set default ('org-' || left(replace(gen_random_uuid()::text, '-', ''), 20));
create unique index if not exists organisations_slug_uidx on public.organisations(slug);

-- Server-only idempotency records. No browser role receives table privileges.
create table if not exists public.recalliq_api_idempotency (
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (length(scope) between 1 and 80),
  idempotency_key text not null check (length(idempotency_key) between 16 and 128),
  payload_hash text not null check (length(payload_hash) = 64),
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_user_id, scope, idempotency_key)
);
create index if not exists recalliq_api_idempotency_created_idx
  on public.recalliq_api_idempotency(created_at);
alter table public.recalliq_api_idempotency enable row level security;
revoke all on public.recalliq_api_idempotency from public, anon, authenticated;
grant select, insert, update, delete on public.recalliq_api_idempotency to service_role;

-- Outbox is separate from memory_operations, which remains the existing append-only history.
create table if not exists public.recalliq_hindsight_outbox (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  customer_id uuid not null,
  ticket_id uuid not null,
  conversation_id uuid not null,
  message_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'retry_wait', 'succeeded', 'dead_letter')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  available_at timestamptz not null default now(),
  lease_owner text,
  lease_expires_at timestamptz,
  last_error_code text check (last_error_code is null or length(last_error_code) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (message_id),
  foreign key (organisation_id, customer_id) references public.customers(organisation_id, id) on delete cascade,
  foreign key (organisation_id, ticket_id, customer_id) references public.tickets(organisation_id, id, customer_id) on delete cascade,
  foreign key (organisation_id, conversation_id, customer_id) references public.conversations(organisation_id, id, customer_id) on delete cascade,
  foreign key (organisation_id, message_id) references public.messages(organisation_id, id) on delete cascade
);
create index if not exists recalliq_hindsight_outbox_claim_idx
  on public.recalliq_hindsight_outbox(status, available_at, created_at)
  where status in ('pending', 'retry_wait', 'processing');
create index if not exists recalliq_hindsight_outbox_org_created_idx
  on public.recalliq_hindsight_outbox(organisation_id, created_at desc);
create index if not exists recalliq_hindsight_outbox_lease_idx
  on public.recalliq_hindsight_outbox(lease_expires_at)
  where status = 'processing';
alter table public.recalliq_hindsight_outbox enable row level security;
revoke all on public.recalliq_hindsight_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.recalliq_hindsight_outbox to service_role;

-- Atomic fixed-window rate limiter, called only by a server-side Supabase secret client.
create table if not exists public.recalliq_api_rate_limits (
  bucket_key text not null check (length(bucket_key) = 64),
  window_start timestamptz not null,
  request_count integer not null check (request_count >= 0),
  primary key (bucket_key, window_start)
);
create index if not exists recalliq_api_rate_limits_window_idx
  on public.recalliq_api_rate_limits(window_start);
alter table public.recalliq_api_rate_limits enable row level security;
revoke all on public.recalliq_api_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.recalliq_api_rate_limits to service_role;

create or replace function public.consume_recalliq_rate_limit(
  p_key text,
  p_maximum integer,
  p_window_seconds integer
)
returns table(allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if p_key is null or length(p_key) <> 64
     or p_maximum is null or p_maximum < 1 or p_maximum > 10000
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_arguments' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  insert into public.recalliq_api_rate_limits(bucket_key, window_start, request_count)
  values (p_key, v_window_start, 1)
  on conflict (bucket_key, window_start)
  do update set request_count = least(public.recalliq_api_rate_limits.request_count + 1, p_maximum + 1)
  returning request_count into v_count;

  -- Opportunistic bounded cleanup avoids an unbounded rate-limit table without
  -- making every request perform a large delete. Idempotency keys expire after 7 days.
  if pg_catalog.random() < 0.01 then
    delete from public.recalliq_api_rate_limits
     where ctid in (
       select r.ctid from public.recalliq_api_rate_limits r
        where r.window_start < clock_timestamp() - interval '48 hours'
        order by r.window_start limit 500
     );
    delete from public.recalliq_api_idempotency
     where ctid in (
       select i.ctid from public.recalliq_api_idempotency i
        where i.created_at < clock_timestamp() - interval '7 days'
        order by i.created_at limit 500
     );
  end if;

  return query select
    v_count <= p_maximum,
    greatest(0, p_maximum - v_count),
    v_window_start + make_interval(secs => p_window_seconds);
end;
$function$;
revoke all on function public.consume_recalliq_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_recalliq_rate_limit(text, integer, integer) to service_role;

create or replace function public.recalliq_create_organisation(
  p_name text,
  p_timezone text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_existing jsonb;
  v_org_id uuid;
  v_hash text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if p_name is null or length(trim(p_name)) < 2 or length(trim(p_name)) > 120 then
    raise exception 'invalid_organisation_name' using errcode = '22023';
  end if;
  if p_timezone is null or length(p_timezone) > 80
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_timezone) then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;

  v_hash := encode(sha256(convert_to(jsonb_build_array(trim(p_name), p_timezone)::text, 'UTF8')), 'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text || ':organisation:' || p_idempotency_key, 0));
  select i.result into v_existing
    from public.recalliq_api_idempotency i
   where i.actor_user_id = v_actor and i.scope = 'organisation.create' and i.idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if (v_existing->>'payload_hash') <> v_hash then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    return (v_existing->>'organisation_id')::uuid;
  end if;

  insert into public.organisations(name, created_by, timezone, slug)
  values (trim(p_name), v_actor, p_timezone,
          coalesce(nullif(trim(both '-' from lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '-', 'g'))), ''), 'organisation')
          || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8))
  returning id into v_org_id;

  insert into public.organisation_members(organisation_id, user_id, role)
  values (v_org_id, v_actor, 'owner');

  insert into public.recalliq_api_idempotency(actor_user_id, scope, idempotency_key, payload_hash, result)
  values (v_actor, 'organisation.create', p_idempotency_key, v_hash,
          jsonb_build_object('organisation_id', v_org_id, 'payload_hash', v_hash));
  return v_org_id;
end;
$function$;
revoke all on function public.recalliq_create_organisation(text, text, text) from public, anon;
grant execute on function public.recalliq_create_organisation(text, text, text) to authenticated;

-- Customer creation is tenant-checked and replay-safe even for the unchanged UI,
-- which predates an explicit customer idempotency-key field.
create or replace function public.recalliq_create_customer(
  p_organisation_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_name text := nullif(trim(p_full_name), '');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_existing jsonb;
  v_hash text;
  v_customer_id uuid;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if p_organisation_id is null or not exists (
    select 1 from public.organisation_members m
     where m.organisation_id = p_organisation_id and m.user_id = v_actor
       and m.role in ('owner', 'admin', 'agent')
  ) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if v_name is null or length(v_name) > 200 then raise exception 'invalid_customer_name' using errcode = '22023'; end if;
  if v_email is not null and (
       length(v_email) > 320
       or length(split_part(v_email, '@', 1)) > 64
       or length(split_part(v_email, '@', 2)) > 253
       or v_email !~ '^[a-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&''*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
     ) then
    raise exception 'invalid_customer_email' using errcode = '22023';
  end if;
  if v_phone is not null and (
       length(v_phone) > 48
       or v_phone !~ '^[+]?[0-9][0-9[:space:]().-]*$'
       or length(regexp_replace(v_phone, '[^0-9]', '', 'g')) < 5
       or length(regexp_replace(v_phone, '[^0-9]', '', 'g')) > 20
     ) then
    raise exception 'invalid_customer_phone' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;

  v_hash := encode(sha256(convert_to(jsonb_build_array(p_organisation_id, v_name, v_email, v_phone)::text, 'UTF8')), 'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text || ':customer:' || p_idempotency_key, 0));
  select i.result into v_existing from public.recalliq_api_idempotency i
   where i.actor_user_id = v_actor and i.scope = 'customer.create' and i.idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if (v_existing->>'payload_hash') <> v_hash then raise exception 'idempotency_conflict' using errcode = '23505'; end if;
    return (v_existing->>'customer_id')::uuid;
  end if;

  insert into public.customers(organisation_id, full_name, email, phone)
  values (p_organisation_id, v_name, v_email, v_phone)
  returning id into v_customer_id;
  insert into public.recalliq_api_idempotency(actor_user_id, scope, idempotency_key, payload_hash, result)
  values (v_actor, 'customer.create', p_idempotency_key, v_hash,
          jsonb_build_object('customer_id', v_customer_id, 'payload_hash', v_hash));
  return v_customer_id;
end;
$function$;
revoke all on function public.recalliq_create_customer(uuid, text, text, text, text) from public, anon;
grant execute on function public.recalliq_create_customer(uuid, text, text, text, text) to authenticated;

create or replace function public.recalliq_create_ticket(
  p_organisation_id uuid,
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
as $function$
declare
  v_actor uuid := auth.uid();
  v_existing jsonb;
  v_hash text;
  v_conversation_id uuid;
  v_ticket_id uuid;
  v_ticket_number bigint;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if p_organisation_id is null or p_customer_id is null
     or not exists (
       select 1 from public.organisation_members m
        where m.organisation_id = p_organisation_id and m.user_id = v_actor
          and m.role in ('owner', 'admin', 'agent')
     ) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_subject is null or length(trim(p_subject)) < 3 or length(trim(p_subject)) > 240 then
    raise exception 'invalid_ticket_subject' using errcode = '22023';
  end if;
  if p_priority is null or p_priority not in ('low', 'normal', 'high', 'urgent') then
    raise exception 'invalid_priority' using errcode = '22023';
  end if;
  if p_channel is null or p_channel not in ('web', 'email', 'chat', 'phone', 'social', 'other') then
    raise exception 'invalid_channel' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  if not exists (select 1 from public.customers c where c.id = p_customer_id and c.organisation_id = p_organisation_id) then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;

  v_hash := encode(sha256(convert_to(jsonb_build_array(p_organisation_id, p_customer_id, trim(p_subject), p_priority, p_channel)::text, 'UTF8')), 'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text || ':ticket:' || p_idempotency_key, 0));
  select i.result into v_existing
    from public.recalliq_api_idempotency i
   where i.actor_user_id = v_actor and i.scope = 'ticket.create' and i.idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if (v_existing->>'payload_hash') <> v_hash then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    return query select (v_existing->>'ticket_id')::uuid,
                        (v_existing->>'conversation_id')::uuid,
                        v_existing->>'ticket_ref';
    return;
  end if;

  insert into public.conversations(organisation_id, customer_id, subject, channel, status)
  values (p_organisation_id, p_customer_id, trim(p_subject), p_channel, 'open')
  returning id into v_conversation_id;

  insert into public.tickets(organisation_id, customer_id, conversation_id, subject, priority, status, created_by)
  values (p_organisation_id, p_customer_id, v_conversation_id, trim(p_subject), p_priority, 'open', v_actor)
  returning id, ticket_number into v_ticket_id, v_ticket_number;

  insert into public.recalliq_api_idempotency(actor_user_id, scope, idempotency_key, payload_hash, result)
  values (v_actor, 'ticket.create', p_idempotency_key, v_hash,
          jsonb_build_object('ticket_id', v_ticket_id, 'conversation_id', v_conversation_id,
                             'ticket_ref', 'RI-' || lpad(v_ticket_number::text, 5, '0'), 'payload_hash', v_hash));
  return query select v_ticket_id, v_conversation_id, 'RI-' || lpad(v_ticket_number::text, 5, '0');
end;
$function$;
revoke all on function public.recalliq_create_ticket(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.recalliq_create_ticket(uuid, uuid, text, text, text, text) to authenticated;

create or replace function public.record_recalliq_message(
  p_organisation_id uuid,
  p_customer_id uuid,
  p_ticket_id uuid,
  p_conversation_id uuid,
  p_message text,
  p_idempotency_key text
)
returns table(message_id uuid, outbox_id uuid, already_recorded boolean)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_existing jsonb;
  v_hash text;
  v_message_id uuid;
  v_outbox_id uuid;
  v_channel text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if p_organisation_id is null or p_customer_id is null or p_ticket_id is null or p_conversation_id is null
     or not exists (
       select 1 from public.organisation_members m
        where m.organisation_id = p_organisation_id and m.user_id = v_actor
          and m.role in ('owner', 'admin', 'agent')
     ) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_message is null or length(trim(p_message)) < 1 or length(p_message) > 12000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  select c.channel into v_channel
    from public.tickets t
    join public.conversations c
      on c.id = t.conversation_id and c.organisation_id = t.organisation_id and c.customer_id = t.customer_id
   where t.id = p_ticket_id and t.organisation_id = p_organisation_id
     and t.customer_id = p_customer_id and t.conversation_id = p_conversation_id;
  if v_channel is null then raise exception 'ticket_conversation_mismatch' using errcode = 'P0002'; end if;

  v_hash := encode(sha256(convert_to(jsonb_build_array(p_organisation_id, p_customer_id, p_ticket_id, p_conversation_id, p_message)::text, 'UTF8')), 'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text || ':message:' || p_idempotency_key, 0));
  select i.result into v_existing
    from public.recalliq_api_idempotency i
   where i.actor_user_id = v_actor and i.scope = 'message.create' and i.idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if (v_existing->>'payload_hash') <> v_hash then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    v_message_id := (v_existing->>'message_id')::uuid;
    select o.id into v_outbox_id from public.recalliq_hindsight_outbox o where o.message_id = v_message_id;
    return query select v_message_id, v_outbox_id, true;
    return;
  end if;

  insert into public.messages(organisation_id, customer_id, conversation_id, ticket_id,
                              sender_type, sender_user_id, body, is_internal, channel)
  values (p_organisation_id, p_customer_id, p_conversation_id, p_ticket_id,
          'agent', v_actor, trim(p_message), false, v_channel)
  returning id into v_message_id;

  insert into public.recalliq_hindsight_outbox(organisation_id, customer_id, ticket_id, conversation_id, message_id)
  values (p_organisation_id, p_customer_id, p_ticket_id, p_conversation_id, v_message_id)
  returning id into v_outbox_id;

  update public.conversations
     set last_message_at = now(), updated_at = now()
   where id = p_conversation_id and organisation_id = p_organisation_id;

  insert into public.recalliq_api_idempotency(actor_user_id, scope, idempotency_key, payload_hash, result)
  values (v_actor, 'message.create', p_idempotency_key, v_hash,
          jsonb_build_object('message_id', v_message_id, 'payload_hash', v_hash));
  return query select v_message_id, v_outbox_id, false;
end;
$function$;
revoke all on function public.record_recalliq_message(uuid, uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.record_recalliq_message(uuid, uuid, uuid, uuid, text, text) to authenticated;

-- Workers claim only rows they own. This function is intentionally service_role-only.
create or replace function public.claim_recalliq_hindsight_outbox(p_limit integer, p_worker_id text)
returns setof public.recalliq_hindsight_outbox
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if p_worker_id is null or length(p_worker_id) < 16 or length(p_worker_id) > 100
     or p_limit is null or p_limit < 1 or p_limit > 10 then
    raise exception 'invalid_worker_claim' using errcode = '22023';
  end if;

  return query
  with candidates as (
    select o.id
      from public.recalliq_hindsight_outbox o
     where (
       (o.status in ('pending', 'retry_wait') and o.available_at <= now())
       or (o.status = 'processing' and o.lease_expires_at < now())
     ) and o.attempt_count < 6
     order by o.available_at, o.created_at
     for update skip locked
     limit p_limit
  )
  update public.recalliq_hindsight_outbox o
     set status = 'processing',
         attempt_count = o.attempt_count + 1,
         lease_owner = p_worker_id,
         lease_expires_at = now() + interval '180 seconds',
         updated_at = now()
    from candidates c
   where o.id = c.id
  returning o.*;
end;
$function$;
revoke all on function public.claim_recalliq_hindsight_outbox(integer, text) from public, anon, authenticated;
grant execute on function public.claim_recalliq_hindsight_outbox(integer, text) to service_role;

-- Finalize provider results and append operation history in one database transaction.
create or replace function public.complete_recalliq_hindsight_outbox(
  p_outbox_id uuid,
  p_worker_id text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_operation public.recalliq_hindsight_outbox%rowtype;
  v_actor uuid;
begin
  if p_outbox_id is null or p_worker_id is null or length(p_worker_id) < 16 or length(p_worker_id) > 100 then
    raise exception 'invalid_worker_claim' using errcode = '22023';
  end if;
  update public.recalliq_hindsight_outbox
     set status = 'succeeded', completed_at = now(), last_error_code = null,
         lease_owner = null, lease_expires_at = null, updated_at = now()
   where id = p_outbox_id and lease_owner = p_worker_id and status = 'processing'
  returning * into v_operation;
  if not found then return false; end if;

  select m.sender_user_id into v_actor from public.messages m
   where m.id = v_operation.message_id and m.organisation_id = v_operation.organisation_id;
  insert into public.memory_operations(organisation_id, customer_id, actor_user_id, operation, status,
                                       reference_id, summary, metadata)
  values (v_operation.organisation_id, v_operation.customer_id, v_actor, 'retain', 'succeeded',
          v_operation.message_id::text, 'Hindsight retention acknowledged by provider.',
          jsonb_build_object('outbox_id', v_operation.id, 'attempt_count', v_operation.attempt_count));
  return true;
end;
$function$;
revoke all on function public.complete_recalliq_hindsight_outbox(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_recalliq_hindsight_outbox(uuid, text) to service_role;

create or replace function public.fail_recalliq_hindsight_outbox(
  p_outbox_id uuid,
  p_worker_id text,
  p_error_code text,
  p_terminal boolean,
  p_retry_at timestamptz
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_operation public.recalliq_hindsight_outbox%rowtype;
  v_actor uuid;
  v_status text;
begin
  if p_outbox_id is null or p_worker_id is null or length(p_worker_id) < 16 or length(p_worker_id) > 100
     or p_error_code is null or length(p_error_code) < 1 or length(p_error_code) > 80
     or p_error_code !~ '^[A-Z0-9_]+$'
     or p_terminal is null or (not p_terminal and (p_retry_at is null or p_retry_at < now() or p_retry_at > now() + interval '2 hours')) then
    raise exception 'invalid_worker_failure' using errcode = '22023';
  end if;
  v_status := case when p_terminal then 'dead_letter' else 'retry_wait' end;
  update public.recalliq_hindsight_outbox
     set status = v_status, last_error_code = p_error_code,
         available_at = case when p_terminal then available_at else p_retry_at end,
         lease_owner = null, lease_expires_at = null, updated_at = now()
   where id = p_outbox_id and lease_owner = p_worker_id and status = 'processing'
  returning * into v_operation;
  if not found then return false; end if;

  select m.sender_user_id into v_actor from public.messages m
   where m.id = v_operation.message_id and m.organisation_id = v_operation.organisation_id;
  insert into public.memory_operations(organisation_id, customer_id, actor_user_id, operation, status,
                                       reference_id, summary, metadata)
  values (v_operation.organisation_id, v_operation.customer_id, v_actor, 'retain',
          case when p_terminal then 'skipped' else 'failed' end,
          v_operation.message_id::text,
          case when p_terminal then 'Hindsight retention was quarantined for operator review.'
               else 'Hindsight retention will be retried.' end,
          jsonb_build_object('outbox_id', v_operation.id, 'attempt_count', v_operation.attempt_count,
                             'error_code', p_error_code));
  return true;
end;
$function$;
revoke all on function public.fail_recalliq_hindsight_outbox(uuid, text, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.fail_recalliq_hindsight_outbox(uuid, text, text, boolean, timestamptz) to service_role;

-- Deployment readiness is computed from the active schema; it does not pretend that
-- Hindsight credentials or a scheduler are configured.
create or replace function public.recalliq_cloud_readiness()
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  with required(table_name) as (
    values ('organisations'), ('organisation_members'), ('customers'), ('conversations'),
           ('tickets'), ('messages'), ('recalliq_api_idempotency'), ('commitments'), ('resolutions'), ('ticket_events'),
           ('customer_memory_banks'), ('memory_operations'), ('audit_events'),
           ('recalliq_hindsight_outbox'), ('recalliq_api_rate_limits')
  ), observed as (
    select r.table_name, c.oid is not null as table_exists,
           coalesce(c.relrowsecurity, false) as rls
      from required r
      left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass('public.' || r.table_name)
  ), functions as (
    select
      pg_catalog.to_regprocedure('public.recalliq_create_organisation(text,text,text)') is not null as create_organisation,
      pg_catalog.to_regprocedure('public.recalliq_create_customer(uuid,text,text,text,text)') is not null as create_customer,
      pg_catalog.to_regprocedure('public.recalliq_create_ticket(uuid,uuid,text,text,text,text)') is not null as create_ticket,
      pg_catalog.to_regprocedure('public.record_recalliq_message(uuid,uuid,uuid,uuid,text,text)') is not null as record_message,
      pg_catalog.to_regprocedure('public.claim_recalliq_hindsight_outbox(integer,text)') is not null as claim_outbox,
      pg_catalog.to_regprocedure('public.complete_recalliq_hindsight_outbox(uuid,text)') is not null as complete_outbox,
      pg_catalog.to_regprocedure('public.fail_recalliq_hindsight_outbox(uuid,text,text,boolean,timestamptz)') is not null as fail_outbox,
      pg_catalog.to_regprocedure('public.consume_recalliq_rate_limit(text,integer,integer)') is not null as rate_limit
  )
  select jsonb_build_object(
    'schemaReady', (select bool_and(table_exists and rls) from observed)
                    and (select create_organisation and create_customer and create_ticket and record_message and claim_outbox and complete_outbox and fail_outbox and rate_limit from functions),
    'rlsReady', (select bool_and(rls) from observed),
    'functionsReady', (select create_organisation and create_customer and create_ticket and record_message and claim_outbox and complete_outbox and fail_outbox and rate_limit from functions),
    'schemaProbeAvailable', true,
    'schemaVersion', 'recalliq-live-schema-v1',
    'tables', (select jsonb_object_agg(table_name, table_exists) from observed),
    'rowLevelSecurity', (select jsonb_object_agg(table_name, rls) from observed),
    'functions', (select to_jsonb(functions) from functions)
  );
$function$;
revoke all on function public.recalliq_cloud_readiness() from public, anon;
grant execute on function public.recalliq_cloud_readiness() to authenticated;

-- Database-enforced write boundary: creation passes through RPCs so idempotency,
-- actor attribution, ticket/conversation consistency and memory outbox writes are atomic.
revoke insert, update, delete on public.conversations, public.tickets, public.messages from public, anon, authenticated;
revoke insert on public.customers from public, anon, authenticated;
-- Customer deletion would cascade into immutable ticket events and historical
-- messages. Keep customer records until a first-class archive/retention workflow
-- exists; do not advertise a deletion path that cannot preserve history.
drop policy if exists customers_delete_org_admin on public.customers;
revoke delete on public.customers from public, anon, authenticated;
-- Provider bank mappings and operation history are maintained only by server code.
revoke insert, update, delete on public.customer_memory_banks, public.memory_operations from public, anon, authenticated;

-- Cover the existing FK columns flagged by the live PostgreSQL advisor. The
-- indexes use the exact FK key order and are safe to add alongside current indexes.
create index if not exists audit_events_actor_user_id_idx on public.audit_events(actor_user_id);
create index if not exists commitments_approved_by_idx on public.commitments(approved_by);
create index if not exists commitments_completed_by_idx on public.commitments(completed_by);
create index if not exists commitments_created_by_idx on public.commitments(created_by);
create index if not exists commitments_org_ticket_customer_fk_idx on public.commitments(organisation_id, ticket_id, customer_id);
create index if not exists commitments_org_source_message_fk_idx on public.commitments(organisation_id, source_message_id);
create index if not exists memory_operations_actor_user_id_idx on public.memory_operations(actor_user_id);
create index if not exists messages_org_conversation_customer_fk_idx on public.messages(organisation_id, conversation_id, customer_id);
create index if not exists messages_org_ticket_customer_fk_idx on public.messages(organisation_id, ticket_id, customer_id);
create index if not exists messages_sender_user_id_idx on public.messages(sender_user_id);
create index if not exists organisations_created_by_idx on public.organisations(created_by);
create index if not exists resolutions_created_by_idx on public.resolutions(created_by);
create index if not exists resolutions_org_ticket_customer_fk_idx on public.resolutions(organisation_id, ticket_id, customer_id);
create index if not exists resolutions_verified_by_idx on public.resolutions(verified_by);
create index if not exists ticket_events_actor_user_id_idx on public.ticket_events(actor_user_id);
create index if not exists tickets_assigned_to_idx on public.tickets(assigned_to);
create index if not exists tickets_created_by_idx on public.tickets(created_by);
create index if not exists tickets_org_conversation_customer_fk_idx on public.tickets(organisation_id, conversation_id, customer_id);

-- Central audit provenance. Authenticated users may read history but cannot forge events.
create or replace function private.capture_recalliq_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_org uuid;
  v_entity uuid;
  v_actor uuid := auth.uid();
  v_action text := lower(tg_op);
  v_summary text;
  v_details jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_org := case when tg_table_name = 'organisations' then nullif(v_row->>'id', '')::uuid
                else nullif(v_row->>'organisation_id', '')::uuid end;
  v_entity := coalesce(nullif(v_row->>'id', ''), nullif(v_row->>'user_id', ''))::uuid;
  if v_actor is null or v_org is null or v_entity is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  v_summary := case tg_table_name
    when 'organisations' then 'Organisation ' || v_action
    when 'organisation_members' then 'Organisation membership ' || v_action
    when 'customers' then 'Customer record ' || v_action
    when 'conversations' then 'Support conversation ' || v_action
    when 'tickets' then 'Support ticket ' || v_action
    when 'messages' then 'Support message ' || v_action
    when 'commitments' then 'Commitment ' || v_action
    when 'resolutions' then 'Resolution ' || v_action
    else 'Record ' || v_action end;

  insert into public.audit_events(organisation_id, actor_user_id, entity_type, entity_id, action, summary, metadata)
  values (v_org, v_actor, tg_table_name, v_entity, v_action, v_summary,
          jsonb_build_object('source', 'database_trigger', 'table', tg_table_name));

  -- ticket_events references the live ticket row. A DELETE has already removed
  -- that row when this AFTER trigger runs, so its history is recorded only in
  -- audit_events (which intentionally has no ticket FK).
  if tg_table_name = 'tickets' and tg_op <> 'DELETE' then
    v_details := jsonb_build_object(
      'status', v_row->>'status',
      'priority', v_row->>'priority',
      'subject', v_row->>'subject'
    );
    insert into public.ticket_events(organisation_id, ticket_id, actor_user_id, event_type, details)
    values (v_org, v_entity, v_actor, 'ticket.' || v_action, v_details);
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;
revoke all on function private.capture_recalliq_audit_event() from public, anon, authenticated;

-- Drop client-controlled inserts. The trigger is now the trusted source of event rows.
drop policy if exists audit_events_insert_org_member on public.audit_events;
drop policy if exists ticket_events_insert_org_member on public.ticket_events;
revoke insert, update, delete on public.audit_events, public.ticket_events from public, anon, authenticated;

-- Audit history is append-only for application and service roles. Database owners
-- can still manage schema/retention during a separately reviewed maintenance event.
create or replace function private.reject_recalliq_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'recalliq_audit_records_are_append_only' using errcode = '55000';
end;
$function$;
revoke all on function private.reject_recalliq_audit_mutation() from public, anon, authenticated;

-- Row triggers do not fire for TRUNCATE. Deny the privilege and add statement
-- triggers as defense in depth, including for service_role connections.
revoke truncate on public.audit_events, public.ticket_events from public, anon, authenticated, service_role;
create or replace function private.reject_recalliq_audit_truncate()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'recalliq_audit_records_are_append_only' using errcode = '55000';
end;
$function$;
revoke all on function private.reject_recalliq_audit_truncate() from public, anon, authenticated;

drop trigger if exists recalliq_audit_events_no_truncate on public.audit_events;
create trigger recalliq_audit_events_no_truncate
  before truncate on public.audit_events
  for each statement execute function private.reject_recalliq_audit_truncate();
drop trigger if exists recalliq_ticket_events_no_truncate on public.ticket_events;
create trigger recalliq_ticket_events_no_truncate
  before truncate on public.ticket_events
  for each statement execute function private.reject_recalliq_audit_truncate();

drop trigger if exists recalliq_audit_events_append_only on public.audit_events;
create trigger recalliq_audit_events_append_only
  before update or delete on public.audit_events
  for each row execute function private.reject_recalliq_audit_mutation();
drop trigger if exists recalliq_ticket_events_append_only on public.ticket_events;
create trigger recalliq_ticket_events_append_only
  before update or delete on public.ticket_events
  for each row execute function private.reject_recalliq_audit_mutation();

drop trigger if exists recalliq_audit_organisations on public.organisations;
create trigger recalliq_audit_organisations after insert or update on public.organisations
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_organisation_members on public.organisation_members;
create trigger recalliq_audit_organisation_members after insert or update or delete on public.organisation_members
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_customers on public.customers;
create trigger recalliq_audit_customers after insert or update or delete on public.customers
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_conversations on public.conversations;
create trigger recalliq_audit_conversations after insert or update or delete on public.conversations
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_tickets on public.tickets;
create trigger recalliq_audit_tickets after insert or update or delete on public.tickets
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_messages on public.messages;
create trigger recalliq_audit_messages after insert or update or delete on public.messages
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_commitments on public.commitments;
create trigger recalliq_audit_commitments after insert or update or delete on public.commitments
  for each row execute function private.capture_recalliq_audit_event();
drop trigger if exists recalliq_audit_resolutions on public.resolutions;
create trigger recalliq_audit_resolutions after insert or update or delete on public.resolutions
  for each row execute function private.capture_recalliq_audit_event();

commit;
