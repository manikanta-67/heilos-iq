const VALID_TYPES = new Set(['world', 'experience', 'observation'])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Classify provider results without mixing malformed responses with records
 * that are validly shaped but belong to another context.
 */
export function classifyHindsightDemoRecallResult(value, expectedContext) {
  if (typeof expectedContext !== 'string' || !expectedContext.trim()) return { status: 'invalid' }
  if (!isRecord(value)) return { status: 'invalid' }
  if (typeof value.id !== 'string' || !value.id.trim() || value.id.length > 160) {
    return { status: 'invalid' }
  }
  if (typeof value.text !== 'string' || !value.text.trim()) return { status: 'invalid' }
  if (typeof value.type !== 'string' || !VALID_TYPES.has(value.type)) return { status: 'invalid' }
  if (typeof value.context !== 'string' || !value.context.trim()) return { status: 'invalid' }
  if (value.context !== expectedContext) return { status: 'out_of_scope' }

  return {
    status: 'verified',
    memory: {
      id: value.id,
      type: value.type,
      text: value.text.slice(0, 1_800),
      scopeVerified: true,
    },
  }
}

/**
 * Produce accurate, mutually exclusive counts for the Memory Impact Lab.
 * Invalid, out-of-scope, and valid-but-not-displayed results are separate.
 */
export function summariseHindsightDemoRecallResults(results, expectedContext, limit = 12) {
  if (!Array.isArray(results)) throw new TypeError('HINDSIGHT_RESULTS_MUST_BE_AN_ARRAY')
  if (typeof expectedContext !== 'string' || !expectedContext.trim()) {
    throw new TypeError('HINDSIGHT_EXPECTED_CONTEXT_REQUIRED')
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('HINDSIGHT_RESULT_LIMIT_INVALID')
  }

  const classified = results.map((result) => classifyHindsightDemoRecallResult(result, expectedContext))
  const verified = classified.flatMap((result) => result.status === 'verified' ? [result.memory] : [])
  const memories = verified.slice(0, limit)

  return {
    memories,
    resultCount: memories.length,
    suppressedOutOfScopeCount: classified.filter((result) => result.status === 'out_of_scope').length,
    suppressedInvalidResultCount: classified.filter((result) => result.status === 'invalid').length,
    omittedByResultLimitCount: Math.max(0, verified.length - memories.length),
  }
}


/** Reject malformed provider envelopes instead of reporting them as an empty recall. */
export function summariseHindsightDemoRecallPayload(payload, expectedContext, limit = 12) {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    throw new TypeError('HINDSIGHT_RECALL_RESPONSE_INVALID')
  }
  return summariseHindsightDemoRecallResults(payload.results, expectedContext, limit)
}
