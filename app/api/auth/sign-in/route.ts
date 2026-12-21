import type { NextRequest } from 'next/server'
import { auth } from '@/lib/auth/server'
import { jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext, displayNameFromUser } from '@/lib/server/auth'
import { authRateLimitResponse } from '@/lib/server/rate-limit'
import { parseOptionalEmail } from '@/lib/server/api-validation.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
  const parsedEmail = parseOptionalEmail(body.email)
  const email = parsedEmail.value
  const password = typeof body.password === 'string' && body.password.length >= 8 && body.password.length <= 1024 ? body.password : null
  if (!parsedEmail.valid || !email || !password) return jsonError('INVALID_CREDENTIALS_FORMAT', 'Enter a valid email address and password.', 400)

  try {
    const limited = await authRateLimitResponse('sign-in', email, request)
    if (limited) return limited

    const result = await auth.signIn.email({ email, password })
    if (result.error) return jsonError('SIGN_IN_FAILED', 'Email or password is incorrect, or the account is unavailable.', 401)

    const { user } = await getAuthenticatedContext()
    if (!user) return jsonError('SIGN_IN_SESSION_UNAVAILABLE', 'Sign-in succeeded but a secure session could not be confirmed. Please try again.', 503)
    return jsonOk({
      authenticated: true,
      user: { id: user.id, ...(user.email ? { email: user.email } : {}), displayName: displayNameFromUser(user) },
    })
  } catch {
    return jsonError('AUTH_CONFIGURATION_UNAVAILABLE', 'Secure cloud authentication is not configured.', 503)
  }
}
