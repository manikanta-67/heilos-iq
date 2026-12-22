import 'server-only'
import { createNeonAuth } from '@neon/auth/next/server'

const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim() || 'https://missing-neon-auth.invalid'
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET?.trim()
  || 'BUILD_ONLY_NEON_AUTH_COOKIE_SECRET_NOT_FOR_RUNTIME'

export const auth = createNeonAuth({
  baseUrl,
  cookies: { secret: cookieSecret },
})

export function assertNeonAuthConfigured() {
  if (!process.env.NEON_AUTH_BASE_URL?.trim() || !process.env.NEON_AUTH_COOKIE_SECRET?.trim()) {
    throw new Error('NEON_AUTH_NOT_CONFIGURED')
  }
}
