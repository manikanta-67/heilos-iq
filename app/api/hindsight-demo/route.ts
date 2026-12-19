import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { constantTimeTokenMatch, checkDurableRateLimit } from '@/lib/server/rate-limit'
import { getHindsightConfig, verifySyntheticDemoBank, retainSyntheticScenario, recallSyntheticScenario } from '@/lib/server/hindsight'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const config = getHindsightConfig()
  if (!config.configured) return jsonError('NOT_CONFIGURED', 'The synthetic Hindsight demo is not configured on the server.', 503)
  const authorization = request.headers.get('authorization')
  const suppliedToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null
  if (!constantTimeTokenMatch(config.operatorToken, suppliedToken)) return jsonError('UNAUTHORIZED', 'The demo operator token is invalid.', 401)
  const body = await readJsonBody(request)
  if (!body || !['status', 'retain', 'recall'].includes(String(body.action))) return jsonError('INVALID_ACTION', 'Choose a supported synthetic demo action.', 400)
  try {
    let limited: Awaited<ReturnType<typeof checkDurableRateLimit>>
    try {
      limited = await checkDurableRateLimit(`hindsight-demo:${config.bankId}:${suppliedToken}`, 12, 60)
    } catch {
      return jsonError('RATE_LIMIT_UNAVAILABLE', 'The rate-limit service is unavailable. Retry after server configuration is complete.', 503)
    }
    if (limited.unavailable) return jsonError('RATE_LIMIT_UNAVAILABLE', 'The rate-limit service is unavailable. Retry after server configuration is complete.', 503)
    if (!limited.allowed) return jsonError('RATE_LIMITED', 'The synthetic demo has reached its request limit. Retry shortly.', 429)
    if (body.action === 'status') {
      const bank = await verifySyntheticDemoBank(config)
      return jsonOk({ action: 'status', status: 'connected', bankName: bank.bankName, checkedAt: new Date().toISOString(), source: 'hindsight' })
    }
    if (body.action === 'retain') {
      const result = await retainSyntheticScenario()
      return jsonOk({ action: 'retain', status: 'retained', bankName: result.bankName, occurredAt: result.occurredAt, message: result.message, source: 'hindsight' })
    }
    const result = await recallSyntheticScenario()
    return jsonOk({ action: 'recall', status: result.memories.length ? 'recalled' : 'empty', bankName: result.bankName, occurredAt: result.occurredAt, memories: result.memories.map(({ id: _id, scopeVerified: _scopeVerified, ...memory }) => memory), resultCount: result.resultCount, source: 'hindsight' })
  } catch {
    return jsonError('HINDSIGHT_OPERATION_FAILED', 'Hindsight did not confirm the requested synthetic operation.', 503)
  }
}
