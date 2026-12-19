import { jsonError, jsonOk } from '@/lib/server/http'
import { displayNameFromUser, getAuthenticatedContext } from '@/lib/server/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { user } = await getAuthenticatedContext()
    if (!user) return jsonOk({ authenticated: false, user: null })
    return jsonOk({
      authenticated: true,
      user: { id: user.id, ...(user.email ? { email: user.email } : {}), displayName: displayNameFromUser(user) },
    })
  } catch {
    return jsonError('AUTH_CONFIGURATION_UNAVAILABLE', 'Secure cloud authentication is not configured.', 503)
  }
}
