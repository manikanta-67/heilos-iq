-- HEILOS IQ Neon application RPCs and private worker functions
-- Snapshot source: preview/neon-auth-migration branch (2026-12-23).
-- Apply only after 001_heilos_iq_core_schema.sql and before 003_tenant_rls_policies.sql.
-- This file records the verified function definitions currently installed in Neon.
-- It does not switch the application from Supabase to Neon.
-- Review against the active Supabase baseline and run the two-tenant acceptance
-- suite on an isolated Neon branch before any production cutover.

CREATE OR REPLACE FUNCTION public.recalliq_cloud_readiness()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.recalliq_create_organisation(p_name text, p_timezone text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.user_id()::uuid;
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
$function$

CREATE OR REPLACE FUNCTION public.recalliq_create_customer(p_organisation_id uuid, p_full_name text, p_email text, p_phone text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.user_id()::uuid;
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
$function$

CREATE OR REPLACE FUNCTION public.recalliq_create_ticket(p_organisation_id uuid, p_customer_id uuid, p_subject text, p_priority text, p_channel text, p_idempotency_key text)
 RETURNS TABLE(ticket_id uuid, conversation_id uuid, ticket_ref text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.user_id()::uuid;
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
$function$

CREATE OR REPLACE FUNCTION public.record_recalliq_message(p_organisation_id uuid, p_customer_id uuid, p_ticket_id uuid, p_conversation_id uuid, p_message text, p_idempotency_key text)
 RETURNS TABLE(message_id uuid, outbox_id uuid, already_recorded boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.user_id()::uuid;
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
$function$

CREATE OR REPLACE FUNCTION public.claim_recalliq_hindsight_outbox(p_limit integer, p_worker_id text)
 RETURNS SETOF recalliq_hindsight_outbox
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.complete_recalliq_hindsight_outbox(p_outbox_id uuid, p_worker_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.fail_recalliq_hindsight_outbox(p_outbox_id uuid, p_worker_id text, p_error_code text, p_terminal boolean, p_retry_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.consume_recalliq_rate_limit(p_key text, p_maximum integer, p_window_seconds integer)
 RETURNS TABLE(allowed boolean, remaining integer, reset_at timestamp with time zone)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$

-- Remove default PUBLIC execute access and explicitly grant only the API RPCs.
-- Worker and rate-limit routines remain executable only by the database owner.
REVOKE ALL ON FUNCTION public.recalliq_cloud_readiness() FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.recalliq_create_organisation(text, text, text) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.recalliq_create_customer(uuid, text, text, text, text) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.recalliq_create_ticket(uuid, uuid, text, text, text, text) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.record_recalliq_message(uuid, uuid, uuid, uuid, text, text) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.claim_recalliq_hindsight_outbox(integer, text) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.complete_recalliq_hindsight_outbox(uuid, text) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.fail_recalliq_hindsight_outbox(uuid, text, text, boolean, timestamp with time zone) FROM PUBLIC, anonymous, authenticated;
REVOKE ALL ON FUNCTION public.consume_recalliq_rate_limit(text, integer, integer) FROM PUBLIC, anonymous, authenticated;

GRANT EXECUTE ON FUNCTION public.recalliq_cloud_readiness() TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalliq_create_organisation(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalliq_create_customer(uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalliq_create_ticket(uuid, uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_recalliq_message(uuid, uuid, uuid, uuid, text, text) TO authenticated;

-- The internal outbox, rate-limit and idempotency tables stay server-only.
REVOKE ALL ON TABLE public.recalliq_hindsight_outbox,
  public.recalliq_api_rate_limits,
  public.recalliq_api_idempotency
FROM PUBLIC, anonymous, authenticated;

