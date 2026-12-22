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
  const rows = await queryNeon<{ ok: number }>('select 1 as ok')
  return rows[0]?.ok === 1
}

export async function consumeNeonRateLimit(key: string, maximum: number, windowSeconds: number) {
  if (!/^[a-f0-9]{64}$/i.test(key) || !Number.isInteger(maximum) || maximum < 1
    || !Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error('INVALID_RATE_LIMIT_ARGUMENTS')
  }
  const rows = await queryNeon<{ allowed: boolean; remaining: number; reset_at: Date | string }>(
    `WITH window AS (
       SELECT to_timestamp(
         floor(extract(epoch from clock_timestamp()) / $2::integer) * $2::integer
       ) AS window_start
     ), updated AS (
       INSERT INTO public.recalliq_api_rate_limits(bucket_key, window_start, request_count)
       SELECT $1, window_start, 1 FROM window
       ON CONFLICT (bucket_key, window_start)
       DO UPDATE SET request_count = least(public.recalliq_api_rate_limits.request_count + 1, $3::integer + 1)
       RETURNING request_count, window_start
     )
     SELECT request_count <= $3::integer AS allowed,
            greatest(0, $3::integer - request_count) AS remaining,
            window_start + make_interval(secs => $2::integer) AS reset_at
       FROM updated`,
    [key, windowSeconds, maximum],
  )
  const row = rows[0]
  if (!row) throw new Error('RATE_LIMIT_RESULT_UNAVAILABLE')
  return {
    allowed: row.allowed,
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
  return withNeonTransaction(async (client) => {
    const result = await client.query<HindsightOutboxRow>(
      `with candidates as (
         select id
           from public.recalliq_hindsight_outbox
          where (
            (status in ('pending', 'retry_wait') and available_at <= now())
            or (status = 'processing' and lease_expires_at < now())
          )
            and attempt_count < 6
          order by available_at, created_at
          for update skip locked
          limit $1
       )
       update public.recalliq_hindsight_outbox o
          set status = 'processing',
              attempt_count = o.attempt_count + 1,
              lease_owner = $2,
              lease_expires_at = now() + interval '180 seconds',
              updated_at = now()
         from candidates c
        where o.id = c.id
       returning o.id, o.organisation_id, o.customer_id, o.ticket_id,
                 o.conversation_id, o.message_id, o.attempt_count`,
      [limit, workerId],
    )
    return result.rows
  })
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
  return withNeonTransaction(async (client) => {
    const updated = await client.query<{
      id: string
      organisation_id: string
      customer_id: string
      message_id: string
      attempt_count: number
    }>(
      `update public.recalliq_hindsight_outbox
          set status = 'succeeded', completed_at = now(), last_error_code = null,
              lease_owner = null, lease_expires_at = null, updated_at = now()
        where id = $1 and lease_owner = $2 and status = 'processing'
      returning id, organisation_id, customer_id, message_id, attempt_count`,
      [outboxId, workerId],
    )
    const operation = updated.rows[0]
    if (!operation) {
      const current = await client.query<{ status: string }>(
        'select status from public.recalliq_hindsight_outbox where id = $1',
        [outboxId],
      )
      return current.rows[0]?.status === 'succeeded'
    }
    const actor = await client.query<{ sender_user_id: string | null }>(
      'select sender_user_id from public.messages where id = $1 and organisation_id = $2',
      [operation.message_id, operation.organisation_id],
    )
    await client.query(
      `insert into public.memory_operations(
         organisation_id, customer_id, actor_user_id, operation, status,
         reference_id, summary, metadata
       ) values ($1, $2, $3, 'retain', 'succeeded', $4,
                 'Hindsight retention acknowledged by provider.',
                 jsonb_build_object('outbox_id', $5::uuid, 'attempt_count', $6::integer))`,
      [operation.organisation_id, operation.customer_id, actor.rows[0]?.sender_user_id ?? null,
        operation.message_id, operation.id, operation.attempt_count],
    )
    return true
  })
}

export async function failHindsightOutbox(input: {
  outboxId: string
  workerId: string
  errorCode: string
  terminal: boolean
  retryAt: string | null
}): Promise<boolean> {
  if (!/^[A-Z0-9_]{1,80}$/.test(input.errorCode)) throw new Error('INVALID_WORKER_FAILURE')
  return withNeonTransaction(async (client) => {
    const updated = await client.query<{
      id: string
      organisation_id: string
      customer_id: string
      message_id: string
      attempt_count: number
    }>(
      `update public.recalliq_hindsight_outbox
          set status = $3,
              last_error_code = $4,
              available_at = case when $5::boolean then available_at else $6::timestamptz end,
              lease_owner = null, lease_expires_at = null, updated_at = now()
        where id = $1 and lease_owner = $2 and status = 'processing'
      returning id, organisation_id, customer_id, message_id, attempt_count`,
      [input.outboxId, input.workerId, input.terminal ? 'dead_letter' : 'retry_wait',
        input.errorCode, input.terminal, input.retryAt],
    )
    const operation = updated.rows[0]
    if (!operation) return false
    const actor = await client.query<{ sender_user_id: string | null }>(
      'select sender_user_id from public.messages where id = $1 and organisation_id = $2',
      [operation.message_id, operation.organisation_id],
    )
    await client.query(
      `insert into public.memory_operations(
         organisation_id, customer_id, actor_user_id, operation, status,
         reference_id, summary, metadata
       ) values ($1, $2, $3, 'retain', $4, $5, $6,
                 jsonb_build_object('outbox_id', $7::uuid, 'attempt_count', $8::integer, 'error_code', $9::text))`,
      [operation.organisation_id, operation.customer_id, actor.rows[0]?.sender_user_id ?? null,
        input.terminal ? 'skipped' : 'failed', operation.message_id,
        input.terminal ? 'Hindsight retention was quarantined for operator review.' : 'Hindsight retention will be retried.',
        operation.id, operation.attempt_count, input.errorCode],
    )
    return true
  })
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

function errorWithCode(message: string, code: string) {
  return Object.assign(new Error(message), { code })
}

export async function recordRecallIqMessage(input: {
  actorUserId: string
  organisationId: string
  customerId: string
  ticketId: string
  conversationId: string
  message: string
  idempotencyKey: string
}) {
  try {
    const result = await withNeonTransaction(async (client) => {
      const payloadHash = createHash('sha256').update(JSON.stringify([
        input.organisationId, input.customerId, input.ticketId, input.conversationId, input.message,
      ])).digest('hex')
      await client.query(
        'select pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`${input.actorUserId}:message:${input.idempotencyKey}`],
      )
      const existing = await client.query<{ result: Record<string, unknown>; payload_hash: string }>(
        `select result, payload_hash from public.recalliq_api_idempotency
          where actor_user_id = $1 and scope = 'message.create' and idempotency_key = $2 limit 1`,
        [input.actorUserId, input.idempotencyKey],
      )
      if (existing.rows[0]) {
        if (existing.rows[0].payload_hash !== payloadHash) {
          throw errorWithCode('idempotency_conflict', '23505')
        }
        const messageId = String(existing.rows[0].result.message_id ?? '')
        const outbox = await client.query<{ id: string }>(
          'select id from public.recalliq_hindsight_outbox where message_id = $1 limit 1',
          [messageId],
        )
        return {
          message_id: messageId,
          outbox_id: outbox.rows[0]?.id ?? null,
          already_recorded: true,
        }
      }

      const membership = await client.query<{ role: string }>(
        `select role from public.organisation_members
          where organisation_id = $1 and user_id = $2 limit 1`,
        [input.organisationId, input.actorUserId],
      )
      if (!membership.rows[0] || !['owner', 'admin', 'agent'].includes(membership.rows[0].role)) {
        throw errorWithCode('not_authorized', '42501')
      }
      if (input.message.trim().length < 1 || input.message.length > 12_000
        || input.idempotencyKey.length < 16 || input.idempotencyKey.length > 128) {
        throw errorWithCode('invalid_message', '22023')
      }
      const context = await client.query<{ channel: string }>(
        `select c.channel
           from public.tickets t
           join public.conversations c
             on c.id = t.conversation_id and c.organisation_id = t.organisation_id and c.customer_id = t.customer_id
          where t.id = $1 and t.organisation_id = $2
            and t.customer_id = $3 and t.conversation_id = $4 limit 1`,
        [input.ticketId, input.organisationId, input.customerId, input.conversationId],
      )
      if (!context.rows[0]) throw errorWithCode('ticket_conversation_mismatch', 'P0002')

      const insertedMessage = await client.query<{ id: string }>(
        `insert into public.messages(
           organisation_id, customer_id, conversation_id, ticket_id,
           sender_type, sender_user_id, body, is_internal, channel
         ) values ($1, $2, $3, $4, 'agent', $5, $6, false, $7)
         returning id`,
        [input.organisationId, input.customerId, input.conversationId, input.ticketId,
          input.actorUserId, input.message.trim(), context.rows[0].channel],
      )
      const messageId = insertedMessage.rows[0]?.id
      if (!messageId) throw errorWithCode('message_insert_unconfirmed', 'P0001')
      const insertedOutbox = await client.query<{ id: string }>(
        `insert into public.recalliq_hindsight_outbox(
           organisation_id, customer_id, ticket_id, conversation_id, message_id
         ) values ($1, $2, $3, $4, $5) returning id`,
        [input.organisationId, input.customerId, input.ticketId, input.conversationId, messageId],
      )
      const outboxId = insertedOutbox.rows[0]?.id
      if (!outboxId) throw errorWithCode('outbox_insert_unconfirmed', 'P0001')
      await client.query(
        'update public.conversations set last_message_at = now(), updated_at = now() where id = $1 and organisation_id = $2',
        [input.conversationId, input.organisationId],
      )
      await client.query(
        `insert into public.recalliq_api_idempotency(
           actor_user_id, scope, idempotency_key, payload_hash, result
         ) values ($1, 'message.create', $2, $3, $4::jsonb)`,
        [input.actorUserId, input.idempotencyKey, payloadHash, JSON.stringify({
          message_id: messageId, outbox_id: outboxId, payload_hash: payloadHash,
        })],
      )
      return { message_id: messageId, outbox_id: outboxId, already_recorded: false }
    })
    return { data: [result], error: null as null }
  } catch (cause) {
    const error = cause && typeof cause === 'object' ? cause as { message?: string; code?: string } : {}
    return {
      data: null,
      error: { message: error.message ?? 'Database operation failed.', code: error.code ?? 'DATABASE_OPERATION_FAILED' },
    }
  }
}
