import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { trustedCloudflareClientIp } from '@/lib/server/client-ip-policy.mjs'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

export function constantTimeTokenMatch(expected: string | undefined, actual: string | null): boolean {
  if (!expected || !actual) return false
  const expectedBuffer = Buffer.from(expected, 'utf8')
  if (expectedBuffer.length < 32) return false
  const actualBuffer = Buffer.from(actual, 'utf8')
  if (expectedBuffer.length !== actualBuffer.length) return false
  return timingSafeEqual(expectedBuffer, actualBuffer)
}

/**
 * Hashes a stable rate-limit scope before persisting it. Never store raw emails,
 * user identifiers, IP addresses, or tokens in the rate-limit table.
 */
export async function checkDurableRateLimit(scope: string, maximum: number, windowSeconds: number) {
  const admin = createSupabaseAdminClient()
  const key = createHash('sha256').update(scope, 'utf8').digest('hex')
  const { data, error } = await admin.rpc('consume_recalliq_rate_limit', {
    p_key: key,
    p_maximum: maximum,
    p_window_seconds: windowSeconds,
  })
  if (error) return { allowed: false, unavailable: true, remaining: 0, resetAt: null as string | null }
  const row = Array.isArray(data) ? data[0] : data
  const allowed = Boolean(row && typeof row === 'object' && 'allowed' in row && row.allowed === true)
  const remaining = row && typeof row === 'object' && 'remaining' in row && typeof row.remaining === 'number' ? row.remaining : 0
  const resetAt = row && typeof row === 'object' && 'reset_at' in row && typeof row.reset_at === 'string' ? row.reset_at : null
  return { allowed, unavailable: false, remaining, resetAt }
}

export async function durableRateLimitResponse(scope: string, maximum = 30, windowSeconds = 60) {
  const { jsonError } = await import('@/lib/server/http')
  try {
    const result = await checkDurableRateLimit(scope, maximum, windowSeconds)
    if (result.unavailable) return jsonError('RATE_LIMIT_UNAVAILABLE', 'The server-side rate limiter is unavailable.', 503)
    if (!result.allowed) {
      const retryAfter = result.resetAt ? Math.max(1, Math.ceil((Date.parse(result.resetAt) - Date.now()) / 1000)) : windowSeconds
      return jsonError('RATE_LIMITED', 'Too many requests. Retry after the current limit window.', 429, { 'Retry-After': String(retryAfter) })
    }
    return null
  } catch {
    return jsonError('RATE_LIMIT_UNAVAILABLE', 'The server-side rate limiter is unavailable.', 503)
  }
}

/** Only trust Cloudflare's client IP header when the deployment explicitly opts in. */
export function trustedClientScope(request: Request): string | null {
  const value = trustedCloudflareClientIp(
    request.headers.get('cf-connecting-ip'),
    process.env.TRUST_CF_CONNECTING_IP === 'true',
  )
  if (!value) return null
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/**
 * Authentication gets independent account and trusted-edge limits. This prevents
 * rotating network addresses from bypassing the per-account budget, while the
 * optional per-IP bucket protects the auth provider from broad credential stuffing.
 * Raw identifiers and addresses are hashed before they reach the database.
 */
export async function authRateLimitResponse(
  action: 'sign-in' | 'sign-up',
  email: string,
  request: Request,
) {
  const accountPolicy = action === 'sign-in'
    ? { maximum: 10, windowSeconds: 900 }
    : { maximum: 5, windowSeconds: 3600 }
  const accountLimit = await durableRateLimitResponse(
    `auth:${action}:account:${email.trim().toLowerCase()}`,
    accountPolicy.maximum,
    accountPolicy.windowSeconds,
  )
  if (accountLimit) return accountLimit

  const ipScope = trustedClientScope(request)
  if (ipScope) {
    const networkLimit = await durableRateLimitResponse(
      `auth:${action}:network:${ipScope}`,
      action === 'sign-in' ? 40 : 12,
      action === 'sign-in' ? 900 : 3600,
    )
    if (networkLimit) return networkLimit
  }
  return null
}
