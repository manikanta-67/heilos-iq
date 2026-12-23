import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, readJsonBody, requirePreviewOrigin, withPreviewCors, previewCorsOptions } from '@/lib/server/http'
import { getHindsightConfig, verifySyntheticDemoBank, retainSyntheticScenario, recallSyntheticScenario } from '@/lib/server/hindsight'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Fixed fictional fixture only; never exposes tenant/customer data.
let windowStartedAt = 0
let requestCount = 0
const WINDOW_MS = 60_000
const MAX_REQUESTS_PER_WINDOW = 24

function allowDemoRequest() {
  const now = Date.now()
  if (now - windowStartedAt >= WINDOW_MS) {
    windowStartedAt = now
    requestCount = 0
  }
  if (requestCount >= MAX_REQUESTS_PER_WINDOW) return false
  requestCount += 1
  return true
}

function respond(request: NextRequest, response: ReturnType<typeof jsonOk> | ReturnType<typeof jsonError>) {
  return withPreviewCors(response, request)
}

export async function OPTIONS(request: NextRequest) {
  return previewCorsOptions(request)
}

export async function POST(request: NextRequest) {
  if (!requirePreviewOrigin(request)) return respond(request, jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403))
  const config = getHindsightConfig()
  if (!config.configured) return respond(request, jsonError('NOT_CONFIGURED', 'Hindsight is not configured on the application server.', 503))
  const body = await readJsonBody(request)
  if (!body || !['status', 'retain', 'recall'].includes(String(body.action))) {
    return respond(request, jsonError('INVALID_ACTION', 'Choose a supported synthetic demo action.', 400))
  }
  if (!allowDemoRequest()) return respond(request, jsonError('RATE_LIMITED', 'The public synthetic demo is busy. Please retry in one minute.', 429))

  try {
    if (body.action === 'status') {
      const bank = await verifySyntheticDemoBank(config, { forceRefresh: true })
      return respond(request, jsonOk({ action: 'status', status: 'connected', bankName: bank.bankName, checkedAt: new Date().toISOString(), source: 'hindsight' }))
    }
    if (body.action === 'retain') {
      const result = await retainSyntheticScenario()
      return respond(request, jsonOk({ action: 'retain', status: 'retained', bankName: result.bankName, occurredAt: result.occurredAt, message: result.message, source: 'hindsight' }))
    }
    const result = await recallSyntheticScenario()
    return respond(request, jsonOk({
      action: 'recall',
      status: result.memories.length ? 'recalled' : 'empty',
      bankName: result.bankName,
      occurredAt: result.occurredAt,
      memories: result.memories.map(({ id: _id, scopeVerified: _scopeVerified, ...memory }) => memory),
      resultCount: result.resultCount,
      source: 'hindsight',
    }))
  } catch {
    return respond(request, jsonError('HINDSIGHT_OPERATION_FAILED', 'Hindsight did not confirm the requested synthetic operation. Check the server-side Hindsight configuration.', 503))
  }
}
