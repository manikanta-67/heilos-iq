import { randomUUID } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { constantTimeTokenMatch, durableRateLimitResponse } from '@/lib/server/rate-limit'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { retainTenantMessage } from '@/lib/server/hindsight-tenant'
import { classifyHindsightWorkerFailure, isTerminalHindsightWorkerFailure } from '@/lib/server/hindsight-worker-policy.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const envelope = await readJsonBody(request, 1_024)
  if (!envelope || Object.keys(envelope).length !== 0) return jsonError('INVALID_WORKER_REQUEST', 'The worker accepts an empty JSON object only.', 400)
  const expectedToken = process.env.MEMORY_WORKER_TOKEN
  const authorization = request.headers.get('authorization')
  const suppliedToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null
  if (!constantTimeTokenMatch(expectedToken, suppliedToken)) return jsonError('UNAUTHORIZED', 'The memory worker token is invalid.', 401)
  const limited = await durableRateLimitResponse(`hindsight-worker:${expectedToken}`, 60, 60)
  if (limited) return limited
  if (process.env.HINDSIGHT_ENABLE_TENANT_MEMORY !== 'true' || !process.env.HINDSIGHT_API_KEY) {
    return jsonError('HINDSIGHT_NOT_CONFIGURED', 'Tenant-scoped Hindsight retention is not enabled.', 503)
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>
  try { admin = createSupabaseAdminClient() } catch {
    return jsonError('WORKER_DATABASE_UNAVAILABLE', 'The memory worker database is not configured.', 503)
  }

  const workerId = `recalliq-worker-${randomUUID()}`
  const { data: claimed, error: claimError } = await admin.rpc('claim_recalliq_hindsight_outbox', {
    p_limit: 1, p_worker_id: workerId,
  })
  if (claimError) return jsonError('MEMORY_QUEUE_UNAVAILABLE', 'The memory operation queue could not be claimed.', 503)
  const operations = Array.isArray(claimed) ? claimed as Array<Record<string, unknown>> : []
  let succeeded = 0
  let retried = 0
  let deadLettered = 0
  let skipped = 0

  for (const operation of operations) {
    const operationId = typeof operation.id === 'string' ? operation.id : ''
    const organisationId = typeof operation.organisation_id === 'string' ? operation.organisation_id : ''
    const customerId = typeof operation.customer_id === 'string' ? operation.customer_id : ''
    const messageId = typeof operation.message_id === 'string' ? operation.message_id : ''
    const ticketId = typeof operation.ticket_id === 'string' ? operation.ticket_id : ''
    const attemptCount = typeof operation.attempt_count === 'number' ? operation.attempt_count : 1
    if (!operationId) {
      skipped += 1
      continue
    }
    if (!organisationId || !customerId || !messageId || !ticketId) {
      // Even malformed claimed work is finalized through the owner-checked RPC,
      // so outbox state and memory-operation history stay transactional.
      const { data: quarantined, error: quarantineError } = await admin.rpc('fail_recalliq_hindsight_outbox', {
        p_outbox_id: operationId,
        p_worker_id: workerId,
        p_error_code: 'INVALID_OUTBOX_RECORD',
        p_terminal: true,
        p_retry_at: null,
      })
      if (!quarantineError && quarantined === true) deadLettered += 1
      else skipped += 1
      continue
    }

    try {
      const source = await admin.from('messages')
        .select('id,organisation_id,customer_id,ticket_id,body,created_at,is_internal,sender_user_id')
        .eq('id', messageId).eq('organisation_id', organisationId)
        .eq('customer_id', customerId).eq('ticket_id', ticketId).maybeSingle()
      if (source.error || !source.data) throw new Error('SOURCE_RECORD_NOT_FOUND')
      if (source.data.is_internal !== false) throw new Error('SOURCE_RECORD_NOT_ELIGIBLE')
      const [customer, ticket] = await Promise.all([
        admin.from('customers').select('id,full_name').eq('id', customerId).eq('organisation_id', organisationId).maybeSingle(),
        admin.from('tickets').select('id,ticket_number,subject').eq('id', ticketId).eq('organisation_id', organisationId).eq('customer_id', customerId).maybeSingle(),
      ])
      if (customer.error || !customer.data || ticket.error || !ticket.data) throw new Error('SOURCE_RECORD_NOT_FOUND')

      // The server-only adapter returns untrusted database values as unknown.
      // Validate each field before passing it to the external memory provider.
      const customerName = customer.data.full_name
      const ticketNumber = ticket.data.ticket_number
      const ticketSubject = ticket.data.subject
      const messageBody = source.data.body
      const occurredAt = source.data.created_at
      if (typeof customerName !== 'string' || !customerName.trim()
          || (typeof ticketNumber !== 'number' && typeof ticketNumber !== 'string')
          || (typeof ticketNumber === 'number' && !Number.isFinite(ticketNumber))
          || typeof ticketSubject !== 'string'
          || typeof messageBody !== 'string'
          || typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt))) {
        throw new Error('SOURCE_RECORD_INVALID')
      }

      await retainTenantMessage({
        organisationId,
        customerId,
        ticketId,
        messageId,
        customerName,
        ticketRef: `RI-${String(ticketNumber).padStart(5, '0')}`,
        ticketSubject,
        message: messageBody,
        occurredAt,
      })

      const { data: completed, error: completionError } = await admin.rpc('complete_recalliq_hindsight_outbox', {
        p_outbox_id: operationId, p_worker_id: workerId,
      })
      if (completionError || completed !== true) throw new Error('WORKER_COMPLETION_NOT_CONFIRMED')
      succeeded += 1
    } catch (cause) {
      const errorCode = classifyHindsightWorkerFailure(cause)
      const terminal = isTerminalHindsightWorkerFailure(errorCode, attemptCount)
      const retrySeconds = Math.min(3_600, 60 * (2 ** Math.max(0, attemptCount - 1)))
      const nextAttemptAt = new Date(Date.now() + retrySeconds * 1000).toISOString()
      const { data: failed, error: failureError } = await admin.rpc('fail_recalliq_hindsight_outbox', {
        p_outbox_id: operationId,
        p_worker_id: workerId,
        p_error_code: errorCode,
        p_terminal: terminal,
        p_retry_at: nextAttemptAt,
      })
      if (!failureError && failed === true) {
        if (terminal) deadLettered += 1
        else retried += 1
      } else {
        // Lease loss or a database outage leaves the item to expire naturally.
        // The queue is never marked complete without the atomic history write.
        skipped += 1
      }
    }
  }

  return jsonOk({ claimed: operations.length, succeeded, retried, deadLettered, skipped })
}
