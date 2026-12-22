import 'server-only'
import { createNeonAuth } from '@neon/auth/next/server'

const rawBaseUrl = process.env.NEON_AUTH_BASE_URL?.trim()
const rawBrowserAuthUrl = process.env.NEXT_PUBLIC_NEON_AUTH_URL?.trim()
const rawCookieSecret = process.env.NEON_AUTH_COOKIE_SECRET?.trim()

// Safe build-time fallbacks keep static compilation independent of production
// credentials. Every runtime auth route calls assertNeonAuthConfigured().
export const auth = createNeonAuth({
  baseUrl: rawBaseUrl || 'https://missing-neon-auth.invalid',
  cookies: {
    secret: rawCookieSecret || 'BUILD_ONLY_NEON_AUTH_COOKIE_SECRET_NOT_FOR_RUNTIME',
  },
})

export function assertNeonAuthConfigured() {
  if (!rawBaseUrl || !rawBrowserAuthUrl || !rawCookieSecret || Buffer.byteLength(rawCookieSecret, 'utf8') < 32) {
    throw new Error('NEON_AUTH_NOT_CONFIGURED')
  }
  if (rawBrowserAuthUrl !== rawBaseUrl) {
    throw new Error('NEON_AUTH_BROWSER_URL_MISMATCH')
  }

  let parsed: URL
  try {
    parsed = new URL(rawBaseUrl)
  } catch {
    throw new Error('NEON_AUTH_URL_INVALID')
  }
  const secureUrl = parsed.protocol === 'https:'
  const localDevelopmentUrl = process.env.NODE_ENV !== 'production'
    && parsed.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(parsed.hostname)
  if ((!secureUrl && !localDevelopmentUrl) || parsed.username || parsed.password
      || parsed.search || parsed.hash || !parsed.pathname.replace(/\\/+$/, '').endsWith('/auth')) {
    throw new Error('NEON_AUTH_URL_INVALID')
  }
}
