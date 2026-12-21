import { auth } from '@/lib/auth/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

export type AuthenticatedUser = {
  id: string
  email?: string
  name?: string
  user_metadata?: Record<string, unknown>
}

type NeonSessionPayload = {
  user?: unknown
  session?: { user?: unknown } | null
}

function isAuthenticatedUser(value: unknown): value is AuthenticatedUser {
  return Boolean(value && typeof value === 'object'
    && typeof (value as Record<string, unknown>).id === 'string'
    && (value as Record<string, unknown>).id)
}

/**
 * Validate the signed Managed Better Auth cookie with Neon. Never authorize
 * from a client-provided user ID or a decoded, unverified session object.
 */
export async function getAuthenticatedContext() {
  const [supabase, sessionResult] = await Promise.all([
    createSupabaseServerClient(),
    auth.getSession(),
  ])
  const payload = sessionResult.data as NeonSessionPayload | null
  const user = payload?.user ?? payload?.session?.user ?? null
  if (sessionResult.error || !isAuthenticatedUser(user)) return { supabase, user: null }
  return { supabase, user }
}

export function displayNameFromUser(user: AuthenticatedUser) {
  const name = typeof user.name === 'string' ? user.name.trim() : ''
  if (name) return name.slice(0, 120)
  const metadataName = user.user_metadata?.display_name
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim().slice(0, 120)
  return user.email?.split('@')[0]?.slice(0, 120) ?? 'User'
}
