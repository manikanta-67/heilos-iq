import type { NextRequest } from 'next/server'
import { cleanText, isUuid, jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { safeDatabaseError } from '@/lib/server/api-guards'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'
import { deriveScopedIdempotencyKey } from '@/lib/server/idempotency-key.mjs'
import { recallCustomerMemories } from '@/lib/server/hindsight-tenant'
import { getSafeHindsightRecallErrorCode, getTenantMemoryRecallMode } from '@/lib/server/hindsight-recall-policy.mjs'
import { createGroundedResponse, GeminiGenerateContentError } from '@/lib/server/gemini-generate-content'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type MessageRow = { id: string; sender_type: string; body: string; created_at: string; is_internal: boolean }
type TicketRow = { id: string; customer_id: string; conversation_id: string; ticket_number: number | string; subject: string; priority: string; status: string; created_at: string; updated_at: string }

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request, 12_000)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)

  const organizationId = body.organizationId
  const customerId = body.customerId
  const ticketId = body.ticketId
  const conversationId = body.conversationId
  const message = cleanText(body.message, 4_000)
  const requestedIdempotencyKey = cleanText(body.idempotencyKey, 128)
  if (!isUuid(organizationId) || !isUuid(customerId) || !isUuid(ticketId) || !isUuid(conversationId)
      || !message || !requestedIdempotencyKey || requestedIdempotencyKey.length < 16) {
    return jsonError('INVALID_ASSISTANT_REQUEST', 'Select a valid organisation, customer and case, then enter a message.', 400)
  }

  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in through Settings → Integrations before using the live assistant.', 401)
    const limited = await durableRateLimitResponse(`assistant:chat:${user.id}`, 20, 60)
    if (limited) return limited

    const membership = await supabase.from('organisation_members').select('role')
      .eq('organisation_id', organizationId).eq('user_id', user.id).maybeSingle()
    if (membership.error || !membership.data || !['owner', 'admin', 'agent'].includes(membership.data.role)) {
      return jsonError('ORGANIZATION_NOT_AUTHORIZED', 'You do not have permission to use the assistant for this organisation.', 403)
    }

    const [customerResult, ticketResult] = await Promise.all([
      supabase.from('customers').select('id,full_name').eq('organisation_id', organizationId).eq('id', customerId).maybeSingle(),
      supabase.from('tickets').select('id,customer_id,conversation_id,ticket_number,subject,priority,status,created_at,updated_at')
        .eq('organisation_id', organizationId).eq('customer_id', customerId).eq('id', ticketId).maybeSingle(),
    ])
    if (customerResult.error || !customerResult.data) return jsonError('CUSTOMER_NOT_FOUND', 'The selected customer is unavailable in this organisation.', 404)
    if (ticketResult.error || !ticketResult.data) return jsonError('CASE_NOT_FOUND', 'The selected case is unavailable for this customer.', 404)

    const ticket = ticketResult.data as TicketRow
    if (ticket.conversation_id !== conversationId) return jsonError('CASE_CONTEXT_MISMATCH', 'The selected conversation does not belong to this case.', 400)

    // Load the current conversation, recent messages and optional historical
    // memory in parallel. Hindsight is bounded and best-effort so a slow
    // memory provider cannot indefinitely hold up the Gemini answer.
    type VerifiedMemory = { id: string; type: string; text: string; sourceId: string }
    type VerifiedMemoryRow = { id: string; created_at: string }
    const conversationPromise = supabase.from('conversations')
      .select('id,customer_id,subject,channel,status,last_message_at')
      .eq('organisation_id', organizationId).eq('customer_id', customerId).eq('id', conversationId).maybeSingle()
    const messagesPromise = supabase.from('messages')
      .select('id,sender_type,body,created_at,is_internal')
      .eq('organisation_id', organizationId).eq('customer_id', customerId).eq('ticket_id', ticketId)
      .eq('conversation_id', conversationId).eq('is_internal', false)
      .order('created_at', { ascending: false }).limit(12)
    const memoryPromise = (async () => {
      const recallMode = getTenantMemoryRecallMode(
        process.env.HINDSIGHT_ENABLE_TENANT_MEMORY,
        process.env.HINDSIGHT_API_KEY,
      )
      let memoryRecallStatus: 'disabled' | 'not_configured' | 'available' | 'unavailable' =
        recallMode === 'ready' ? 'unavailable' : recallMode
      const verifiedMemoryRows: VerifiedMemoryRow[] = []
      const verifiedMemories: VerifiedMemory[] = []

      if (recallMode === 'ready') {
        try {
          const recalled = await recallCustomerMemories({
            organisationId: organizationId,
            customerId,
            query: message,
            timeoutMs: 5_000,
          })
          const memoryCandidates = recalled.flatMap((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return []
            const memory = item as Record<string, unknown>
            const context = typeof memory.context === 'string' ? memory.context : ''
            const match = context.match(/^heilos:message:([0-9a-f-]{36})$/i)
            const sourceId = match?.[1]
            if (!sourceId || !UUID_PATTERN.test(sourceId) || typeof memory.id !== 'string' || !memory.id.trim()
              || memory.id.length > 160 || typeof memory.text !== 'string' || !memory.text.trim()
              || typeof memory.type !== 'string' || !['world', 'experience', 'observation'].includes(memory.type)) return []
            return [{ id: memory.id, type: memory.type, text: memory.text.slice(0, 1_000), sourceId }]
          }).slice(0, 12)
          const memorySourceIds = [...new Set(memoryCandidates.map((item) => item.sourceId))]
          if (memorySourceIds.length) {
            const verification = await supabase.from('messages').select('id,created_at')
              .eq('organisation_id', organizationId).eq('customer_id', customerId)
              .eq('is_internal', false).in('id', memorySourceIds)
            if (verification.error) throw new Error('HINDSIGHT_PROVENANCE_UNAVAILABLE')
            verifiedMemoryRows.push(...((verification.data ?? []) as VerifiedMemoryRow[]))
          }
          const verifiedMemoryIds = new Set(verifiedMemoryRows.map((row) => row.id))
          verifiedMemories.push(...memoryCandidates.filter((item) => verifiedMemoryIds.has(item.sourceId)))
          memoryRecallStatus = 'available'
        } catch (cause) {
          // Never log customer text, memory content, identifiers or credentials.
          console.warn(`[HEILOS RecallIQ] Historical memory recall skipped (${getSafeHindsightRecallErrorCode(cause)}).`)
          memoryRecallStatus = 'unavailable'
        }
      }

      return { memoryRecallStatus, verifiedMemoryRows, verifiedMemories }
    })()

    const [conversationResult, messageResult, memoryContext] = await Promise.all([
      conversationPromise,
      messagesPromise,
      memoryPromise,
    ])
    if (conversationResult.error || !conversationResult.data) return jsonError('CONVERSATION_NOT_FOUND', 'The selected case conversation could not be verified.', 404)
    if (messageResult.error) return jsonError('CASE_HISTORY_UNAVAILABLE', 'The authorised case history could not be loaded.', 503)

    const recentMessages = ((messageResult.data ?? []) as MessageRow[]).reverse()
    const { memoryRecallStatus, verifiedMemoryRows, verifiedMemories } = memoryContext
    const verifiedMemoryIds = new Set(verifiedMemoryRows.map((row) => row.id))
    const ticketRef = `RI-${String(ticket.ticket_number).padStart(5, '0')}`
    const evidenceLabels = new Map<string, string>([[ticket.id, `Case ${ticketRef}: ${ticket.subject}`]])
    for (const row of recentMessages) evidenceLabels.set(row.id, `Case message · ${formatEvidenceTime(row.created_at)}`)
    for (const row of verifiedMemoryRows) {
      if (verifiedMemoryIds.has(row.id) && !evidenceLabels.has(row.id)) {
        evidenceLabels.set(row.id, `Earlier customer message · ${formatEvidenceTime(row.created_at)}`)
      }
    }

    const generated = await createGroundedResponse({
      customer: { name: customerResult.data.full_name },
      case: {
        source_id: ticket.id,
        reference: ticketRef,
        subject: ticket.subject,
        priority: ticket.priority,
        status: ticket.status,
        created_at: ticket.created_at,
        updated_at: ticket.updated_at,
      },
      conversation: {
        subject: conversationResult.data.subject,
        channel: conversationResult.data.channel,
        status: conversationResult.data.status,
        last_message_at: conversationResult.data.last_message_at,
      },
      recent_messages: recentMessages.map((row) => ({
        source_id: row.id,
        sender_type: row.sender_type,
        body: row.body.slice(0, 2_000),
        created_at: row.created_at,
      })),
      verified_hindsight_memories: verifiedMemories.map((memory) => ({
        memory_type: memory.type,
        source_id: memory.sourceId,
        memory_text: memory.text,
      })),
      question: message,
    })

    const evidenceIds = [...new Set(generated.evidenceIds)]
    if (evidenceIds.some((id) => !evidenceLabels.has(id))) {
      return jsonError('EVIDENCE_VALIDATION_FAILED', 'The assistant returned a source reference that could not be verified. No response was saved.', 502)
    }
    const evidence = evidenceIds.map((id) => ({ id, label: evidenceLabels.get(id) ?? 'Verified case source' }))

    // Save only after answer/evidence validation. The existing RPC atomically
    // stores the authenticated support interaction and its Hindsight outbox row.
    const idempotencyKey = deriveScopedIdempotencyKey([
      user.id, organizationId, customerId, ticketId, conversationId,
    ], requestedIdempotencyKey)
    const { data: persisted, error: persistenceError } = await supabase.rpc('record_recalliq_message', {
      p_organisation_id: organizationId,
      p_customer_id: customerId,
      p_ticket_id: ticketId,
      p_conversation_id: conversationId,
      p_message: message,
      p_idempotency_key: idempotencyKey,
    })
    if (persistenceError) {
      const safe = safeDatabaseError(persistenceError)
      return jsonError(safe.code, safe.message, safe.status)
    }
    const first = Array.isArray(persisted) ? persisted[0] : persisted
    if (!first || typeof first !== 'object' || !('message_id' in first) || !('outbox_id' in first)
      || !isUuid(first.message_id) || !isUuid(first.outbox_id)) {
      return jsonError('ASSISTANT_PERSISTENCE_UNCONFIRMED', 'The answer was generated, but its source interaction was not confirmed as saved.', 503)
    }

    return jsonOk({
      answer: generated.answer,
      evidence,
      interactionId: first.message_id,
      memoryOutboxId: first.outbox_id,
      memoryStatus: 'queued',
      memoryRecallStatus,
      alreadyRecorded: first.already_recorded === true,
      model: generated.model,
    })
  } catch (cause) {
    if (cause instanceof GeminiGenerateContentError) {
      return jsonError(cause.code, geminiErrorMessage(cause.code), cause.status)
    }
    const code = cause instanceof Error ? cause.message : ''
    if (code === 'HINDSIGHT_TENANT_MEMORY_DISABLED') {
      return jsonError('HINDSIGHT_NOT_CONFIGURED', 'Tenant-scoped Hindsight memory is disabled or missing server configuration.', 503)
    }
    if (code.includes('BANK_SCOPE') || code.includes('BANK_MAPPING')) {
      return jsonError('HINDSIGHT_BANK_SCOPE_INVALID', 'The customer memory bank failed its ownership or mapping check.', 503)
    }
    return jsonError('ASSISTANT_UNAVAILABLE', 'The live assistant could not complete this request. Check the cloud configuration and try again.', 503)
  }
}

function geminiErrorMessage(code: string) {
  switch (code) {
    case 'GEMINI_NOT_CONFIGURED': return 'Gemini is not configured on the server. Add GEMINI_API_KEY to the server environment.'
    case 'GEMINI_MODEL_NOT_CONFIGURED': return 'GEMINI_MODEL is missing. Set it to a model enabled for your Gemini project.'
    case 'GEMINI_AUTH_FAILED': return 'Gemini rejected the server credential. Check the API key and project permissions.'
    case 'GEMINI_MODEL_UNAVAILABLE': return 'The configured Gemini model was not found or is not available to this project.'
    case 'GEMINI_RATE_LIMITED': return 'Gemini rate limits were reached. Retry after a short pause.'
    case 'GEMINI_REQUEST_REJECTED': return 'Gemini rejected the request format or model parameters.'
    case 'GEMINI_CONNECTION_FAILED': return 'The server could not connect to Gemini.'
    case 'GEMINI_UPSTREAM_UNAVAILABLE': return 'Gemini is temporarily unavailable.'
    case 'GEMINI_RESPONSE_BLOCKED': return 'Gemini blocked the response under its safety filters. Rephrase the question or review the source records.'
    case 'GEMINI_OUTPUT_TRUNCATED': return 'Gemini stopped before completing the structured answer. Try a shorter question.'
    default: return 'Gemini returned a response the assistant could not safely validate.'
  }
}

function formatEvidenceTime(value: string) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : 'time unavailable'
}
