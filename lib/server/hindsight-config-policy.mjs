/** A demo operator bearer token must contain at least 32 UTF-8 bytes. This checks length, not entropy. */
export function hasStrongHindsightOperatorToken(value) {
  return typeof value === 'string' && new TextEncoder().encode(value).byteLength >= 32
}
