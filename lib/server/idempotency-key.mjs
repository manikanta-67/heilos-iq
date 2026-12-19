import { createHash } from 'node:crypto'

/**
 * Derive a stable, non-reversible idempotency key for one actor and resource
 * scope. Framing with JSON avoids delimiter ambiguity between input fields.
 */
export function deriveScopedIdempotencyKey(scope, clientKey) {
  if (!Array.isArray(scope) || scope.length < 1 || scope.length > 8
      || scope.some((part) => typeof part !== 'string' || !part || part.length > 256)
      || typeof clientKey !== 'string' || clientKey.length < 16 || clientKey.length > 128) {
    throw new TypeError('Invalid idempotency key scope')
  }
  return createHash('sha256').update(JSON.stringify([ ...scope, clientKey ]), 'utf8').digest('hex')
}
