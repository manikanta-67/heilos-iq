import { auth, assertNeonAuthConfigured } from '@/lib/auth/server'
import { authRateLimitResponse } from '@/lib/server/rate-limit'
import { jsonError, requireSameOrigin } from '@/lib/server/http'
import { parseOptionalEmail } from '@/lib/server/api-validation.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function handlers() {
  assertNeonAuthConfigured()
  return auth.handler()
}

async function handleMutation(request: Request, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE') {
  if (!requireSameOrigin(request as Parameters<typeof requireSameOrigin>[0])) {
    return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  }

  if (method === 'POST') {
    const path = new URL(request.url).pathname.replace(/\/+$/, '')
    const action = path.endsWith('/sign-in/email')
      ? 'sign-in'
      : path.endsWith('/sign-up/email')
        ? 'sign-up'
        : null

    if (action) {
      const declaredLength = Number(request.headers.get('content-length') ?? 0)
      if (declaredLength > 8_192) return jsonError('REQUEST_TOO_LARGE', 'The authentication request is too large.', 413)
      let body: unknown
      try { body = await request.clone().json() } catch { return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400) }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
      }
      const emailField = parseOptionalEmail((body as Record<string, unknown>).email)
      if (!emailField.valid || !emailField.value) {
        return jsonError('INVALID_EMAIL', 'Enter a valid email address.', 400)
      }
      const limited = await authRateLimitResponse(action, emailField.value, request)
      if (limited) return limited
    }
  }

  try {
    return await handlers()[method](request)
  } catch {
    return jsonError('AUTH_SERVICE_UNAVAILABLE', 'The authentication service is temporarily unavailable. Please retry.', 503)
  }
}

export async function GET(request: Request) {
  try { return await handlers().GET(request) }
  catch { return jsonError('AUTH_SERVICE_UNAVAILABLE', 'The authentication service is temporarily unavailable. Please retry.', 503) }
}

export async function POST(request: Request) {
  return handleMutation(request, 'POST')
}

export async function PUT(request: Request) {
  return handleMutation(request, 'PUT')
}

export async function PATCH(request: Request) {
  return handleMutation(request, 'PATCH')
}

export async function DELETE(request: Request) {
  return handleMutation(request, 'DELETE')
}
