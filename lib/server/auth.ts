import 'server-only'
import { createClient } from '@neon/neon-js'
import { auth, assertNeonAuthConfigured } from '@/lib/auth/server'

export async function getAuthenticatedUser() {
  assertNeonAuthConfigured()
  const { data, error } = await auth.getSession()
  if (error) throw new Error('NEON_AUTH_SESSION_UNAVAILABLE')
  const user = data?.user
  if (!user || typeof user.id !== 'string') return null
  return {
    ...user,
    id: user.id,
    email: typeof user.email === 'string' ? user.email : undefined,
    name: typeof user.name === 'string' ? user.name : undefined,
    user_metadata: {
      ...(user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {}),
      display_name: typeof user.name === 'string' ? user.name : undefined,
    },
  }
}

export async function getAuthenticatedContext() {
  const dataApiUrl = process.env.NEON_DATA_API_URL?.trim()
  if (!dataApiUrl) throw new Error('NEON_DATA_API_NOT_CONFIGURED')

  const user = await getAuthenticatedUser()
  if (!user) {
    const supabase = createClient({ dataApi: { url: dataApiUrl, getToken: async () => null } })
    return { supabase, user: null }
  }

  const { data, error } = await auth.token()
  if (error || !data?.token) throw new Error('NEON_AUTH_TOKEN_UNAVAILABLE')

  const supabase = createClient({
    dataApi: {
      url: dataApiUrl,
      getToken: async () => data.token,
    },
  })
  return { supabase, user }
}

export function displayNameFromUser(user: {
  name?: string
  user_metadata?: Record<string, unknown>
  email?: string
}) {
  const metadataName = user.user_metadata?.display_name
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim().slice(0, 120)
  if (typeof user.name === 'string' && user.name.trim()) return user.name.trim().slice(0, 120)
  return user.email?.split('@')[0]?.slice(0, 120) ?? 'User'
}
