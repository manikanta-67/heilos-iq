import { createSupabaseServerClient } from '@/lib/supabase/server'

export async function getAuthenticatedContext() {
  const supabase = await createSupabaseServerClient()
  // getUser validates the access token with Supabase Auth; do not authorize from getSession alone.
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return { supabase, user: null }
  return { supabase, user: data.user }
}

export function displayNameFromUser(user: { user_metadata?: Record<string, unknown>; email?: string }) {
  const metadataName = user.user_metadata?.display_name
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim().slice(0, 120)
  return user.email?.split('@')[0]?.slice(0, 120) ?? 'User'
}
