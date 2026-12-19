-- Run on an isolated Supabase branch AFTER the RecallIQ additive migration.
-- This read-only structural smoke test raises an exception when release gates fail.
DO $verify$
DECLARE
  required_tables text[] := ARRAY[
    'organisations','organisation_members','customers','conversations','tickets','messages',
    'commitments','resolutions','ticket_events','customer_memory_banks','memory_operations',
    'audit_events','recalliq_api_idempotency','recalliq_hindsight_outbox','recalliq_api_rate_limits'
  ];
  table_name text;
  missing_count integer;
  rls_missing integer;
  audit_trigger_count integer;
  truncate_trigger_count integer;
  expected_fk_indexes text[] := ARRAY[
    'audit_events_actor_user_id_idx','commitments_approved_by_idx','commitments_completed_by_idx',
    'commitments_created_by_idx','commitments_org_ticket_customer_fk_idx','commitments_org_source_message_fk_idx',
    'memory_operations_actor_user_id_idx','messages_org_conversation_customer_fk_idx',
    'messages_org_ticket_customer_fk_idx','messages_sender_user_id_idx','organisations_created_by_idx',
    'resolutions_created_by_idx','resolutions_org_ticket_customer_fk_idx','resolutions_verified_by_idx',
    'ticket_events_actor_user_id_idx','tickets_assigned_to_idx','tickets_created_by_idx',
    'tickets_org_conversation_customer_fk_idx'
  ];
  missing_indexes integer;
  idempotency_cleanup_index boolean;
BEGIN
  SELECT count(*) INTO missing_count
  FROM unnest(required_tables) t(name)
  WHERE to_regclass('public.' || t.name) IS NULL;
  IF missing_count <> 0 THEN RAISE EXCEPTION 'RecallIQ migration missing % required tables', missing_count; END IF;

  SELECT count(*) INTO rls_missing
  FROM unnest(required_tables) t(name)
  JOIN pg_class c ON c.oid = to_regclass('public.' || t.name)
  WHERE NOT c.relrowsecurity;
  IF rls_missing <> 0 THEN RAISE EXCEPTION 'RLS missing on % RecallIQ tables', rls_missing; END IF;

  IF has_table_privilege('anon','public.customers','INSERT')
     OR has_table_privilege('authenticated','public.customers','INSERT')
     OR has_table_privilege('anon','public.audit_events','INSERT')
     OR has_table_privilege('authenticated','public.audit_events','INSERT')
     OR has_table_privilege('authenticated','public.ticket_events','INSERT')
     OR has_table_privilege('authenticated','public.messages','INSERT')
     OR has_table_privilege('authenticated','public.messages','UPDATE')
     OR has_table_privilege('authenticated','public.messages','DELETE')
     OR has_table_privilege('authenticated','public.tickets','INSERT')
     OR has_table_privilege('authenticated','public.conversations','INSERT')
     OR has_table_privilege('authenticated','public.customers','DELETE')
     OR has_table_privilege('anon','public.customers','DELETE')
     OR has_table_privilege('service_role','public.audit_events','TRUNCATE')
     OR has_table_privilege('service_role','public.ticket_events','TRUNCATE')
     OR has_table_privilege('anon','public.audit_events','TRUNCATE')
     OR has_table_privilege('authenticated','public.ticket_events','TRUNCATE') THEN
    RAISE EXCEPTION 'Authenticated role has direct write privileges on transaction-controlled tables';
  END IF;

  IF has_table_privilege('anon','public.recalliq_hindsight_outbox','SELECT')
     OR has_table_privilege('authenticated','public.recalliq_hindsight_outbox','SELECT')
     OR has_table_privilege('authenticated','public.recalliq_api_idempotency','SELECT')
     OR has_table_privilege('authenticated','public.recalliq_api_rate_limits','SELECT') THEN
    RAISE EXCEPTION 'A private infrastructure table is visible to browser roles';
  END IF;

  IF NOT has_function_privilege('authenticated','public.recalliq_create_customer(uuid,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.recalliq_create_ticket(uuid,uuid,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.record_recalliq_message(uuid,uuid,uuid,uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.claim_recalliq_hindsight_outbox(integer,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.complete_recalliq_hindsight_outbox(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.fail_recalliq_hindsight_outbox(uuid,text,text,boolean,timestamptz)','EXECUTE')
     OR has_function_privilege('authenticated','public.claim_recalliq_hindsight_outbox(integer,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.complete_recalliq_hindsight_outbox(uuid,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.fail_recalliq_hindsight_outbox(uuid,text,text,boolean,timestamptz)','EXECUTE') THEN
    RAISE EXCEPTION 'RPC grants do not match the intended user/worker boundary';
  END IF;

  SELECT count(*) INTO audit_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal
    AND t.tgname LIKE 'recalliq_audit_%' AND t.tgenabled <> 'D';
  IF audit_trigger_count < 8 THEN RAISE EXCEPTION 'Expected at least 8 enabled audit triggers, found %', audit_trigger_count; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'recalliq_audit_events_append_only' AND tgenabled <> 'D')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'recalliq_ticket_events_append_only' AND tgenabled <> 'D') THEN
    RAISE EXCEPTION 'Append-only audit enforcement triggers are missing';
  END IF;

  SELECT count(*) INTO truncate_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal AND t.tgenabled <> 'D'
    AND t.tgname IN ('recalliq_audit_events_no_truncate','recalliq_ticket_events_no_truncate');
  IF truncate_trigger_count <> 2 THEN
    RAISE EXCEPTION 'Expected both audit TRUNCATE rejection triggers, found %', truncate_trigger_count;
  END IF;

  SELECT count(*) INTO missing_indexes
  FROM unnest(expected_fk_indexes) i(name)
  WHERE to_regclass('public.' || i.name) IS NULL;
  IF missing_indexes <> 0 THEN RAISE EXCEPTION 'Missing % foreign-key support indexes', missing_indexes; END IF;

  SELECT to_regclass('public.recalliq_api_idempotency_created_idx') IS NOT NULL INTO idempotency_cleanup_index;
  IF NOT idempotency_cleanup_index THEN RAISE EXCEPTION 'Missing bounded idempotency retention cleanup index'; END IF;

  RAISE NOTICE 'RecallIQ structural security smoke test passed: 15 RLS tables, private infrastructure, RPC write controls, append-only UPDATE/DELETE/TRUNCATE protection and 18 FK indexes.';
END;
$verify$;
