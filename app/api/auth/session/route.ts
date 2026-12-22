import { jsonError, jsonOk } from '@/lib/server/http'
import { displayNameFromUser, getAuthenticatedUser } from '@/lib/server/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const user = await getAuthenticatedUser()
    if (!user) return jsonOk({ authenticated: false, user: null })
    return jsonOk({
      authenticated: true,
      user: { id: user.id, ...(user.email ? { email: user.email } : {}), displayName: displayNameFromUser(user) },
    })
  } catch {
    return jsonError('AUTH_CONFIGURATION_UNAVAILABLE', 'Secure Neon authentication is not configured.', 503)
  }
}
