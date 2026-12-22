import type { NextRequest } from 'next/server'
import { deriveScopedIdempotencyKey } from '@/lib/server/idempotency-key.mjs'
import { cleanText, isUuid, jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { safeDatabaseError } from '@/lib/server/api-guards'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'
import { recordRecallIqMessage } from '@/lib/server/neon-admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request, 20_000)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
  const message = cleanText(body.message, 12_000)
  const idempotencyKey = cleanText(body.idempotencyKey, 128)
  if (!isUuid(body.organizationId) || !isUuid(body.customerId) || !isUuid(body.ticketId) || !isUuid(body.conversationId)
      || !message || !idempotencyKey || idempotencyKey.length < 16) {
    return jsonError('INVALID_INTERACTION', 'The interaction is missing valid tenant, customer, ticket, conversation or idempotency information.', 400)
  }
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in before recording an interaction.', 401)
    const limited = await durableRateLimitResponse(`message:create:${user.id}`, 30, 60)
    if (limited) return limited
    // The Alpha 9 client keys an interaction by message text only. Add the
    // authenticated resource scope so identical text in another case cannot
    // collide with an earlier, otherwise valid idempotency key.
    const scopedIdempotencyKey = deriveScopedIdempotencyKey([
      user.id, String(body.organizationId), String(body.customerId), String(body.ticketId), String(body.conversationId),
    ], idempotencyKey)
    const { data, error } = await recordRecallIqMessage({
      actorUserId: user.id,
      organisationId: String(body.organizationId),
      customerId: String(body.customerId),
      ticketId: String(body.ticketId),
      conversationId: String(body.conversationId),
      message,
      idempotencyKey: scopedIdempotencyKey,
    })
    if (error) {
      const safe = safeDatabaseError(error)
      return jsonError(safe.code, safe.message, safe.status)
    }
    const first = Array.isArray(data) ? data[0] : data
    if (!first || typeof first !== 'object' || !('message_id' in first) || !('outbox_id' in first)
        || !isUuid(first.message_id) || !isUuid(first.outbox_id)) {
      return jsonError('INTERACTION_NOT_CONFIRMED', 'The interaction and memory queue were not confirmed by the database.', 503)
    }
    const alreadyRecorded = first.already_recorded === true
    return jsonOk({
      interactionId: first.message_id,
      memoryOutboxId: first.outbox_id,
      alreadyRecorded,
      message: alreadyRecorded ? 'This interaction was already saved. Its existing memory-retention status is unchanged.' : 'Interaction persisted and memory retention queued.',
    }, alreadyRecorded ? 200 : 201)
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The interaction service is unavailable.', 503)
  }
}
