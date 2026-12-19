import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (user) {
      const limited = await durableRateLimitResponse(`auth-sign-out:${user.id}`, 12, 60)
      if (limited) return limited
    }
    if (user) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) return jsonError('SIGN_OUT_FAILED', 'The secure session could not be closed.', 503)
    }
    return jsonOk({ authenticated: false })
  } catch {
    return jsonError('AUTH_CONFIGURATION_UNAVAILABLE', 'Secure cloud authentication is not configured.', 503)
  }
}
