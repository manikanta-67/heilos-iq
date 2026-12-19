/**
 * Build collision-resistant IDs for local demonstration records.
 * This is identity hygiene only; it is not an authentication or authorization token.
 */
export function createLocalId(prefix: string): string {
  const normalizedPrefix = prefix.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16) || 'HEILOS'
  const suffix = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  return `${normalizedPrefix}-${suffix}`
}
