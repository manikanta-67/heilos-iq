import type { NextRequest } from 'next/server'
import { auth, assertNeonAuthConfigured } from '@/lib/auth/server'
import { authRateLimitResponse } from '@/lib/server/rate-limit'
import { jsonError, requireSameOrigin, readJsonBody } from '@/lib/server/http'
import { parseOptionalEmail } from '@/lib/server/api-validation.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type AuthRouteContext = {
  params: Promise<{ path: string[] }>
}

function handlers() {
  assertNeonAuthConfigured()
  return auth.handler()
}

async function handleMutation(
  request: Request,
  context: AuthRouteContext,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
) {
  try {
    if (!requireSameOrigin(request as NextRequest)) {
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
        const body = await readJsonBody(request.clone() as NextRequest, 8_192)
        if (!body) return jsonError('INVALID_AUTH_REQUEST', 'A valid, bounded JSON authentication request is required.', 400)

        const emailField = parseOptionalEmail(body.email)
        if (!emailField.valid || !emailField.value) {
          return jsonError('INVALID_EMAIL', 'Enter a valid email address.', 400)
        }
        const password = body.password
        if (typeof password !== 'string' || password.length < (action === 'sign-up' ? 10 : 1) || password.length > 1_024) {
          return jsonError('INVALID_PASSWORD', action === 'sign-up' ? 'Use a password containing at least 10 characters.' : 'Enter your password.', 400)
        }
        if (action === 'sign-up') {
          const name = typeof body.name === 'string' ? body.name.trim() : ''
          if (name.length < 2 || name.length > 120) {
            return jsonError('INVALID_NAME', 'Enter a name between 2 and 120 characters.', 400)
          }
        }
        const limited = await authRateLimitResponse(action, emailField.value, request as NextRequest)
        if (limited) return limited
      }
    }

    return await handlers()[method](request, context)
  } catch {
    return jsonError('AUTH_SERVICE_UNAVAILABLE', 'The authentication service is temporarily unavailable. Please retry.', 503)
  }
}

export async function GET(request: Request, context: AuthRouteContext) {
  try { return await handlers().GET(request, context) }
  catch { return jsonError('AUTH_SERVICE_UNAVAILABLE', 'The authentication service is temporarily unavailable. Please retry.', 503) }
}

export async function POST(request: Request, context: AuthRouteContext) {
  return handleMutation(request, context, 'POST')
}

export async function PUT(request: Request, context: AuthRouteContext) {
  return handleMutation(request, context, 'PUT')
}

export async function PATCH(request: Request, context: AuthRouteContext) {
  return handleMutation(request, context, 'PATCH')
}

export async function DELETE(request: Request, context: AuthRouteContext) {
  return handleMutation(request, context, 'DELETE')
}
