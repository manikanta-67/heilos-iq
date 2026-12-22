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
    id: user.id,
    ...(typeof user.email === 'string' ? { email: user.email } : {}),
    ...(typeof user.name === 'string' ? { name: user.name } : {}),
  }
}

export async function getAuthenticatedContext() {
  const dataApiUrl = process.env.NEON_DATA_API_URL?.trim()
  if (!dataApiUrl) throw new Error('NEON_DATA_API_NOT_CONFIGURED')

  const user = await getAuthenticatedUser()
  if (!user) {
    const supabase = createClient({
      dataApi: {
        url: dataApiUrl,
        getToken: async () => null,
      },
    })
    return { supabase, user: null }
  }

  const tokenMethod = auth.token as unknown as () => Promise<{
    data?: { token?: string }
    error?: unknown
  }>
  if (typeof tokenMethod !== 'function') throw new Error('NEON_AUTH_TOKEN_METHOD_UNAVAILABLE')

  const { data, error } = await tokenMethod()
  const accessToken = typeof data?.token === 'string' ? data.token.trim() : ''
  if (error || !accessToken) throw new Error('NEON_AUTH_TOKEN_UNAVAILABLE')

  const supabase = createClient({
    dataApi: {
      url: dataApiUrl,
      getToken: async () => accessToken,
    },
  })
  return { supabase, user }
}

export function displayNameFromUser(user: {
  name?: string
  email?: string
}) {
  if (typeof user.name === 'string' && user.name.trim()) return user.name.trim().slice(0, 120)
  return user.email?.split('@')[0]?.slice(0, 120) ?? 'User'
}
