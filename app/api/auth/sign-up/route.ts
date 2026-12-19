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
  const displayName = cleanText(body.displayName, 120)
  const password = typeof body.password === 'string' && body.password.length >= 10 && body.password.length <= 1024 ? body.password : null
  if (!parsedEmail.valid || !email || !displayName || displayName.length < 2 || !password) {
    return jsonError('INVALID_SIGN_UP_INPUT', 'Enter a valid email, name, and password of at least 10 characters.', 400)
  }
  try {
    const limited = await authRateLimitResponse('sign-up', email, request)
    if (limited) return limited
    const { supabase } = await getAuthenticatedContext()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    })
    if (error || !data.user) return jsonError('SIGN_UP_FAILED', 'The account could not be created. Check the email address and project sign-up settings.', 400)
    if (!data.session) return jsonOk({ confirmationRequired: true })
    return jsonOk({ authenticated: true, confirmationRequired: false, user: { id: data.user.id, ...(data.user.email ? { email: data.user.email } : {}), displayName: displayNameFromUser(data.user) } }, 201)
  } catch {
    return jsonError('AUTH_CONFIGURATION_UNAVAILABLE', 'Secure cloud authentication is not configured.', 503)
  }
}
