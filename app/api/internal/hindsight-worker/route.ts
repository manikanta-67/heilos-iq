import { randomUUID } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { constantTimeTokenMatch, durableRateLimitResponse } from '@/lib/server/rate-limit'
import {
  claimHindsightOutbox,
  completeHindsightOutbox,
  failHindsightOutbox,
  getHindsightSourceRecords,
} from '@/lib/server/neon-admin'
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

  const workerId = `recalliq-worker-${randomUUID()}`
  let operations: Awaited<ReturnType<typeof claimHindsightOutbox>>
  try {
    operations = await claimHindsightOutbox(1, workerId)
  } catch {
    return jsonError('MEMORY_QUEUE_UNAVAILABLE', 'The memory operation queue could not be claimed.', 503)
  }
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
      try {
        const recorded = await failHindsightOutbox({
          outboxId: operationId, workerId, errorCode: 'INVALID_OUTBOX_RECORD',
          terminal: true, retryAt: null,
        })
        if (recorded) deadLettered += 1
        else skipped += 1
      } catch { skipped += 1 }
      continue
    }

    try {
      const source = await getHindsightSourceRecords({
        organisationId, customerId, ticketId, messageId,
      })
      if (!source || source.is_internal !== false) throw new Error('SOURCE_RECORD_NOT_ELIGIBLE')

      await retainTenantMessage({
        organisationId,
        customerId,
        ticketId,
        messageId,
        customerName: source.customer_name,
        ticketRef: `RI-${String(source.ticket_number).padStart(5, '0')}`,
        ticketSubject: source.ticket_subject,
        message: source.body,
        occurredAt: source.created_at,
      })

      const completed = await completeHindsightOutbox(operationId, workerId)
      if (!completed) throw new Error('WORKER_COMPLETION_NOT_CONFIRMED')
      succeeded += 1
    } catch (cause) {
      const errorCode = classifyHindsightWorkerFailure(cause)
      const terminal = isTerminalHindsightWorkerFailure(errorCode, attemptCount)
      const retrySeconds = Math.min(3_600, 60 * (2 ** Math.max(0, attemptCount - 1)))
      const nextAttemptAt = new Date(Date.now() + retrySeconds * 1000).toISOString()
      try {
        const recorded = await failHindsightOutbox({
          outboxId: operationId,
          workerId,
          errorCode,
          terminal,
          retryAt: nextAttemptAt,
        })
        if (recorded) {
          if (terminal) deadLettered += 1
          else retried += 1
        } else skipped += 1
      } catch { skipped += 1 }
    }
  }

  return jsonOk({ claimed: operations.length, succeeded, retried, deadLettered, skipped })
}
