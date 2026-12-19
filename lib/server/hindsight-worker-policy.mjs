/** Convert upstream/internal failures into safe, bounded, stable audit codes. */
export function classifyHindsightWorkerFailure(error) {
  const message = error instanceof Error ? error.message : ''
  if (message === 'HINDSIGHT_TENANT_MEMORY_DISABLED') return 'HINDSIGHT_NOT_CONFIGURED'
  if (message === 'HINDSIGHT_CUSTOMER_BANK_SCOPE_MISMATCH' || message === 'HINDSIGHT_BANK_MAPPING_CONFLICT') {
    return 'TENANT_BANK_SCOPE_MISMATCH'
  }
  if (message === 'HINDSIGHT_RETAIN_NOT_CONFIRMED') return 'RETAIN_NOT_CONFIRMED'
  if (message === 'HINDSIGHT_BANK_MAPPING_UNAVAILABLE' || message === 'HINDSIGHT_BANK_MAPPING_WRITE_FAILED') {
    return 'HINDSIGHT_PROVIDER_FAILURE'
  }
  if (message === 'SOURCE_RECORD_NOT_FOUND' || message === 'SOURCE_RECORD_NOT_ELIGIBLE') return message
  // Provider failures and database mapping read/write failures are retried;
  // they are not automatically misclassified as permanent tenant conflicts.
  return 'HINDSIGHT_PROVIDER_FAILURE'
}

export function isTerminalHindsightWorkerFailure(errorCode, attemptCount) {
  if (!Number.isInteger(attemptCount) || attemptCount < 1) return true
  return attemptCount >= 6 || [
    'SOURCE_RECORD_NOT_FOUND',
    'SOURCE_RECORD_NOT_ELIGIBLE',
    'TENANT_BANK_SCOPE_MISMATCH',
  ].includes(errorCode)
}
