import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, readJsonBody, requirePreviewOrigin, withPreviewCors, previewCorsOptions } from '@/lib/server/http'
import { getHindsightConfig, verifySyntheticDemoBank, retainSyntheticScenario, recallSyntheticScenario } from '@/lib/server/hindsight'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// This endpoint only exposes a fixed fictional fixture, never tenant/customer data.
// A small process-local cap protects the public demo from accidental rapid repeats.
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

export async function POST(request: NextRequest) {
  if (!requirePreviewOrigin(request)) return withPreviewCors(jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const config = getHindsightConfig()
  if (!config.configured) return jsonError('NOT_CONFIGURED', 'Hindsight is not configured on the application server.', 503), request)
  const body = await readJsonBody(request)
  if (!body || !['status', 'retain', 'recall'].includes(String(body.action))) {
    return jsonError('INVALID_ACTION', 'Choose a supported synthetic demo action.', 400), request)
  }
  if (!allowDemoRequest()) return jsonError('RATE_LIMITED', 'The public synthetic demo is busy. Please retry in one minute.', 429), request)

  try {
    if (body.action === 'status') {
      const bank = await verifySyntheticDemoBank(config)
      return withPreviewCors(jsonOk({ action: 'status', status: 'connected', bankName: bank.bankName, checkedAt: new Date().toISOString(), source: 'hindsight' }), request)
    }
    if (body.action === 'retain') {
      const result = await retainSyntheticScenario()
      return jsonOk({ action: 'retain', status: 'retained', bankName: result.bankName, occurredAt: result.occurredAt, message: result.message, source: 'hindsight' })
    }
    const result = await recallSyntheticScenario()
    return jsonOk({
      action: 'recall',
      status: result.memories.length ? 'recalled' : 'empty',
      bankName: result.bankName,
      occurredAt: result.occurredAt,
      memories: result.memories.map(({ id: _id, scopeVerified: _scopeVerified, ...memory }) => memory),
      resultCount: result.resultCount,
      source: 'hindsight',
    }), request)
  } catch {
    return jsonError('HINDSIGHT_OPERATION_FAILED', 'Hindsight did not confirm the requested synthetic operation. Check the server-side Hindsight configuration.', 503)
  }
}

export async function OPTIONS(request: NextRequest) {
  return previewCorsOptions(request)
}
