import type { NextRequest } from 'next/server'
import { cleanText, isUuid, jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { recallCustomerMemories } from '@/lib/server/hindsight-tenant'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request, 8_192)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
  const query = cleanText(body.query, 4_000)
  if (!isUuid(body.organizationId) || !isUuid(body.customerId) || !query) {
    return jsonError('INVALID_RECALL_QUERY', 'A valid organisation, customer and recall query are required.', 400)
  }

  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in before recalling customer memory.', 401)
    const limited = await durableRateLimitResponse(`hindsight:recall:${user.id}`, 15, 60)
    if (limited) return limited

    const customerResult = await supabase.from('customers').select('id')
      .eq('organisation_id', body.organizationId).eq('id', body.customerId).maybeSingle()
    if (customerResult.error || !customerResult.data) return jsonError('CUSTOMER_NOT_FOUND', 'The customer could not be found in this organisation.', 404)

    const results = await recallCustomerMemories({
      organisationId: String(body.organizationId),
      customerId: String(body.customerId),
      query,
      timeoutMs: 8_000,
    })
    const candidates = results.flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return []
      const memory = item as Record<string, unknown>
      const context = typeof memory.context === 'string' ? memory.context : ''
      const match = context.match(/^heilos:message:([0-9a-f-]{36})$/i)
      const sourceId = match?.[1]
      if (!sourceId || !UUID_PATTERN.test(sourceId) || typeof memory.id !== 'string' || !memory.id.trim()
        || memory.id.length > 160 || typeof memory.text !== 'string' || !memory.text.trim()
        || typeof memory.type !== 'string' || !['world', 'experience', 'observation'].includes(memory.type)) return []
      return [{ id: memory.id, type: memory.type, text: memory.text.slice(0, 1800), sourceId }]
    }).slice(0, 30)

    const sourceIds = [...new Set(candidates.map((item) => item.sourceId))]
    const sourceRows = sourceIds.length ? await supabase.from('messages').select('id')
      .eq('organisation_id', body.organizationId).eq('customer_id', body.customerId)
      .eq('is_internal', false).in('id', sourceIds) : { data: [], error: null }
    if (sourceRows.error) return jsonError('MEMORY_PROVENANCE_UNAVAILABLE', 'Memory source records could not be verified.', 503)
    const verifiedIds = new Set((sourceRows.data ?? []).map((item: { id: string }) => item.id))
    const memories = candidates.filter((item) => verifiedIds.has(item.sourceId)).map((item) => ({
      id: item.id, type: item.type, text: item.text, sourceMessageId: item.sourceId,
    }))

    return jsonOk({
      status: memories.length ? 'recalled' : 'empty',
      memories,
      resultCount: memories.length,
      omittedUnverifiedCount: Math.max(0, results.length - memories.length),
    })
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : ''
    if (code === 'HINDSIGHT_TENANT_MEMORY_DISABLED') return jsonError('HINDSIGHT_NOT_CONFIGURED', 'Tenant-scoped Hindsight memory is disabled or missing server configuration.', 503)
    if (code.includes('BANK_SCOPE') || code.includes('BANK_MAPPING')) return jsonError('HINDSIGHT_BANK_SCOPE_INVALID', 'The customer memory bank failed its ownership or mapping check.', 503)
    return jsonError('HINDSIGHT_OPERATION_FAILED', 'Hindsight memory retrieval is unavailable. No demo memory was substituted.', 503)
  }
}
