import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { cleanText, isUuid, jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { safeDatabaseError } from '@/lib/server/api-guards'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'
import { parseEnumField } from '@/lib/server/api-validation.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type TicketRow = { id: string; organisation_id: string; customer_id: string; conversation_id: string; ticket_number: number | string; subject: string; priority: string; status: string; created_at: string; updated_at: string }
type ConversationRow = { id: string; channel: string }

export async function GET(request: NextRequest) {
  const organizationId = request.nextUrl.searchParams.get('organizationId')
  const customerId = request.nextUrl.searchParams.get('customerId')
  if (!isUuid(organizationId) || (customerId && !isUuid(customerId))) {
    return jsonError('INVALID_CASE_QUERY', 'A valid organisation and optional customer identifier are required.', 400)
  }
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in to view support cases.', 401)
    const limited = await durableRateLimitResponse(`tickets:list:${user.id}:${organizationId}`, 90, 60)
    if (limited) return limited
    let query = supabase.from('tickets')
      .select('id,organisation_id,customer_id,conversation_id,ticket_number,subject,priority,status,created_at,updated_at')
      .eq('organisation_id', organizationId)
      .order('updated_at', { ascending: false }).limit(100)
    if (customerId) query = query.eq('customer_id', customerId)
    const { data: tickets, error } = await query
    if (error) return jsonError('CASES_UNAVAILABLE', 'Support cases could not be loaded.', 503)
    const rows = (tickets ?? []) as TicketRow[]
    if (!rows.length) return jsonOk({ cases: [] })

    const conversationIds = [...new Set(rows.map((row) => row.conversation_id))]
    const { data: conversations, error: conversationError } = await supabase.from('conversations')
      .select('id,channel').eq('organisation_id', organizationId).in('id', conversationIds).limit(100)
    if (conversationError) return jsonError('CONVERSATIONS_UNAVAILABLE', 'Support case conversations could not be loaded.', 503)
    const byId = new Map(((conversations ?? []) as ConversationRow[]).map((row) => [row.id, row.channel]))
    if (rows.some((row) => !byId.has(row.conversation_id))) {
      // Composite foreign keys guarantee this relation. Do not silently hide
      // tickets if the read path ever observes an integrity or policy mismatch.
      return jsonError('CASE_RELATIONSHIP_INTEGRITY', 'A support case relationship could not be verified.', 503)
    }
    const cases = rows.map((row) => ({
      ticketId: row.id,
      conversationId: row.conversation_id,
      ticketRef: `RI-${String(row.ticket_number).padStart(5, '0')}`,
      customerId: row.customer_id,
      subject: row.subject,
      priority: row.priority,
      channel: byId.get(row.conversation_id) ?? 'other',
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
    return jsonOk({ cases })
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The support case service is unavailable.', 503)
  }
}

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request, 8_192)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
  const subject = cleanText(body.subject, 240)
  const priorityResult = parseEnumField(body.priority, ['low', 'normal', 'high', 'urgent'], 'normal')
  const channelResult = parseEnumField(body.channel, ['web', 'email', 'chat', 'phone', 'social', 'other'], 'email')
  const priority = priorityResult.value
  const channel = channelResult.value
  const suppliedIdempotencyKey = cleanText(body.idempotencyKey, 128)
  if (!isUuid(body.organizationId) || !isUuid(body.customerId) || !subject || subject.length < 3
      || !priorityResult.valid || !channelResult.valid
      || (body.idempotencyKey !== undefined && (!suppliedIdempotencyKey || suppliedIdempotencyKey.length < 16))) {
    return jsonError('INVALID_CASE', 'The organisation, customer, subject, priority or channel is invalid.', 400)
  }
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in before creating a case.', 401)
    const limited = await durableRateLimitResponse(`ticket:create:${user.id}`, 30, 60)
    if (limited) return limited
    // Preserve the original Alpha 9 UI contract while making rapid duplicate
    // submissions idempotent when no explicit client key is supplied.
    const idempotencyKey = suppliedIdempotencyKey ?? createHash('sha256').update([
      user.id, body.organizationId, body.customerId, subject, priority, channel, Math.floor(Date.now() / 30_000),
    ].join('\u0000')).digest('hex')
    const { data, error } = await supabase.rpc('recalliq_create_ticket', {
      p_organisation_id: body.organizationId,
      p_customer_id: body.customerId,
      p_subject: subject,
      p_priority: priority,
      p_channel: channel,
      p_idempotency_key: idempotencyKey,
    })
    if (error) {
      const safe = safeDatabaseError(error)
      return jsonError(safe.code, safe.message, safe.status)
    }
    const first = Array.isArray(data) ? data[0] : data
    if (!first || typeof first !== 'object' || !('ticket_id' in first) || !('conversation_id' in first) || !('ticket_ref' in first)) {
      return jsonError('CASE_CREATE_UNCONFIRMED', 'The case operation did not return confirmed identifiers.', 503)
    }
    return jsonOk({ ticketId: String(first.ticket_id), conversationId: String(first.conversation_id), ticketRef: String(first.ticket_ref) }, 201)
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The support case service is unavailable.', 503)
  }
}
