import 'server-only'
import { createHash } from 'node:crypto'
import { Pool, type PoolClient, type QueryResultRow } from '@neondatabase/serverless'

let pool: Pool | null = null

export function getNeonPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim()
  if (!connectionString) throw new Error('NEON_DATABASE_NOT_CONFIGURED')
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
      allowExitOnIdle: true,
    })
    pool.on('error', () => {
      // Never log connection strings or provider error payloads.
      console.error('[HEILOS IQ] A pooled database connection failed.')
    })
  }
  return pool
}

export async function queryNeon<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const result = await getNeonPool().query<T>(text, values)
  return result.rows
}

export async function withNeonTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getNeonPool().connect()
  try {
    await client.query('BEGIN')
    await client.query("SET LOCAL statement_timeout = '15s'")
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export async function checkNeonConnection(): Promise<boolean> {
  // A successful TCP/SQL round trip is not enough: verify the app's production
  // schema, tenant-scoped RLS, and every RPC used by authenticated workflows.
  const rows = await queryNeon<{
    organisations_ready: boolean
    customers_ready: boolean
    tickets_ready: boolean
    messages_ready: boolean
    rls_ready: boolean
    core_rpcs_ready: boolean
    rate_limit_rpc_ready: boolean
    memory_worker_rpcs_ready: boolean
  }>(`
    select
      to_regclass('public.organisations') is not null as organisations_ready,
      to_regclass('public.customers') is not null as customers_ready,
      to_regclass('public.tickets') is not null as tickets_ready,
      to_regclass('public.messages') is not null as messages_ready,
      (
        select count(*) = 15
          from pg_catalog.pg_class c
          join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public'
           and c.relkind = 'r'
           and c.relname = any(array[
             'audit_events', 'commitments', 'conversations', 'customer_memory_banks',
             'customers', 'memory_operations', 'messages', 'organisation_members',
             'organisations', 'recalliq_api_idempotency', 'recalliq_api_rate_limits',
             'recalliq_hindsight_outbox', 'resolutions', 'ticket_events', 'tickets'
           ])
           and c.relrowsecurity
      ) as rls_ready,
      (
        to_regprocedure('public.recalliq_cloud_readiness()') is not null
        and to_regprocedure('public.recalliq_create_organisation(text,text,text)') is not null
        and to_regprocedure('public.recalliq_create_customer(uuid,text,text,text,text)') is not null
        and to_regprocedure('public.recalliq_create_ticket(uuid,uuid,text,text,text,text)') is not null
        and to_regprocedure('public.record_recalliq_message(uuid,uuid,uuid,uuid,text,text)') is not null
      ) as core_rpcs_ready,
      to_regprocedure('public.consume_recalliq_rate_limit(text,integer,integer)') is not null as rate_limit_rpc_ready,
      (
        to_regprocedure('public.claim_recalliq_hindsight_outbox(integer,text)') is not null
        and to_regprocedure('public.complete_recalliq_hindsight_outbox(uuid,text)') is not null
        and to_regprocedure('public.fail_recalliq_hindsight_outbox(uuid,text,text,boolean,timestamptz)') is not null
      ) as memory_worker_rpcs_ready
  `)
  const row = rows[0]
  return Boolean(row && Object.values(row).every((value) => value === true))
}

export async function consumeNeonRateLimit(key: string, maximum: number, windowSeconds: number) {
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('INVALID_RATE_LIMIT_KEY')
  const rows = await queryNeon<{
    allowed: boolean
    remaining: number
    reset_at: Date | string
  }>(
    'select * from public.consume_recalliq_rate_limit($1::text, $2::integer, $3::integer)',
    [key, maximum, windowSeconds],
  )
  const row = rows[0]
  if (!row) throw new Error('RATE_LIMIT_RESULT_UNAVAILABLE')
  return {
    allowed: row.allowed === true,
    remaining: row.remaining,
    resetAt: row.reset_at instanceof Date ? row.reset_at.toISOString() : new Date(row.reset_at).toISOString(),
  }
}

export async function getCustomerMemoryBankMapping(organisationId: string, customerId: string) {
  const rows = await queryNeon<{ bank_id: string }>(
    'select bank_id from public.customer_memory_banks where organisation_id = $1 and customer_id = $2 limit 1',
    [organisationId, customerId],
  )
  return rows[0]?.bank_id ?? null
}

export async function saveCustomerMemoryBankMapping(organisationId: string, customerId: string, bankId: string) {
  return withNeonTransaction(async (client) => {
    const lockKey = `hindsight-bank:${organisationId}:${customerId}`
    await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey])
    const existing = await client.query<{ bank_id: string }>(
      'select bank_id from public.customer_memory_banks where organisation_id = $1 and customer_id = $2 limit 1',
      [organisationId, customerId],
    )
    if (existing.rows[0]) {
      if (existing.rows[0].bank_id !== bankId) throw new Error('HINDSIGHT_BANK_MAPPING_CONFLICT')
      return
    }
    await client.query(
      `insert into public.customer_memory_banks(organisation_id, customer_id, provider, bank_id)
       values ($1, $2, 'hindsight', $3)`,
      [organisationId, customerId, bankId],
    )
  })
}

export type HindsightOutboxRow = {
  id: string
  organisation_id: string
  customer_id: string
  ticket_id: string
  conversation_id: string
  message_id: string
  attempt_count: number
}

export async function claimHindsightOutbox(limit: number, workerId: string): Promise<HindsightOutboxRow[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10 || workerId.length < 16 || workerId.length > 100) {
    throw new Error('INVALID_WORKER_CLAIM')
  }
  return queryNeon<HindsightOutboxRow>(
    'select * from public.claim_recalliq_hindsight_outbox($1::integer, $2::text)',
    [limit, workerId],
  )
}

export async function getHindsightSourceRecords(input: {
  organisationId: string
  customerId: string
  ticketId: string
  messageId: string
}) {
  const rows = await queryNeon<{
    message_id: string
    body: string
    created_at: string
    is_internal: boolean
    customer_name: string
    ticket_number: number | string
    ticket_subject: string
  }>(
    `select m.id as message_id, m.body, m.created_at, m.is_internal,
            c.full_name as customer_name, t.ticket_number, t.subject as ticket_subject
       from public.messages m
       join public.customers c
         on c.id = m.customer_id and c.organisation_id = m.organisation_id
       join public.tickets t
         on t.id = m.ticket_id and t.customer_id = m.customer_id and t.organisation_id = m.organisation_id
      where m.id = $1 and m.organisation_id = $2 and m.customer_id = $3
        and m.ticket_id = $4
      limit 1`,
    [input.messageId, input.organisationId, input.customerId, input.ticketId],
  )
  return rows[0] ?? null
}

export async function completeHindsightOutbox(outboxId: string, workerId: string): Promise<boolean> {
  const rows = await queryNeon<{ completed: boolean }>(
    'select public.complete_recalliq_hindsight_outbox($1::uuid, $2::text) as completed',
    [outboxId, workerId],
  )
  return rows[0]?.completed === true
}

export async function failHindsightOutbox(input: {
  outboxId: string
  workerId: string
  errorCode: string
  terminal: boolean
  retryAt: string | null
}): Promise<boolean> {
  if (!/^[A-Z0-9_]{1,80}$/.test(input.errorCode)) throw new Error('INVALID_WORKER_FAILURE')
  const rows = await queryNeon<{ completed: boolean }>(
    'select public.fail_recalliq_hindsight_outbox($1::uuid, $2::text, $3::text, $4::boolean, $5::timestamptz) as completed',
    [input.outboxId, input.workerId, input.errorCode, input.terminal, input.retryAt],
  )
  return rows[0]?.completed === true
}

export async function listHindsightOutboxForOrganisation(organisationId: string) {
  return queryNeon<{
    id: string
    organisation_id: string
    message_id: string
    status: string
    attempt_count: number
    available_at: string | null
    last_error_code: string | null
    created_at: string
    completed_at: string | null
  }>(
    `select id, organisation_id, message_id, status, attempt_count, available_at,
            last_error_code, created_at, completed_at
       from public.recalliq_hindsight_outbox
      where organisation_id = $1
      order by created_at desc limit 100`,
    [organisationId],
  )
}
