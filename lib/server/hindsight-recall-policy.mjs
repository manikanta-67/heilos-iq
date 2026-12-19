const SAFE_RECALL_ERRORS = new Set([
  'HINDSIGHT_TENANT_MEMORY_DISABLED',
  'HINDSIGHT_BANK_MAPPING_UNAVAILABLE',
  'HINDSIGHT_CUSTOMER_BANK_CREATE_UNCONFIRMED',
  'HINDSIGHT_CUSTOMER_BANK_SCOPE_MISMATCH',
  'HINDSIGHT_BANK_MAPPING_WRITE_FAILED',
  'HINDSIGHT_BANK_MAPPING_CONFLICT',
  'HINDSIGHT_RESPONSE_TOO_LARGE',
  'HINDSIGHT_RESPONSE_INVALID',
  'HINDSIGHT_PROVIDER_FAILURE',
  'HINDSIGHT_PROVENANCE_UNAVAILABLE',
])

/**
 * Historical memory is an optional enhancement to the live assistant.
 * Current-case evidence remains independently authorized and usable when the
 * tenant memory feature is disabled or its server credential is absent.
 */
export function getTenantMemoryRecallMode(enabledValue, apiKey) {
  if (enabledValue !== 'true') return 'disabled'
  if (typeof apiKey !== 'string' || !apiKey.trim()) return 'not_configured'
  return 'ready'
}

/** Return only a known, non-sensitive operational code for server logs. */
export function getSafeHindsightRecallErrorCode(error) {
  const candidate = error && typeof error === 'object' && 'message' in error
    ? error.message
    : typeof error === 'string' ? error : ''
  return typeof candidate === 'string' && SAFE_RECALL_ERRORS.has(candidate)
    ? candidate
    : 'HINDSIGHT_RECALL_UNAVAILABLE'
}
