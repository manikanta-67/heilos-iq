import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, cleanText, readJsonBody, requireSameOrigin } from '@/lib/server/http'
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
    const { supabase } = await getAuthenticatedContext()
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error || !data.user) return jsonError('SIGN_IN_FAILED', 'Email or password is incorrect, or the account is unavailable.', 401)
    return jsonOk({ authenticated: true, user: { id: data.user.id, ...(data.user.email ? { email: data.user.email } : {}), displayName: displayNameFromUser(data.user) } })
  } catch {
    return jsonError('AUTH_CONFIGURATION_UNAVAILABLE', 'Secure cloud authentication is not configured.', 503)
  }
}
