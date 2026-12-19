import 'server-only'
import { createClient } from '@supabase/supabase-js'

/** Server-only privileged client using the current Supabase secret key (legacy service_role fallback). */
export function createSupabaseAdminClient() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !secretKey) throw new Error('Supabase server secret configuration is missing.')

  return createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { 'X-HEILOS-Service': 'RecallIQ-Worker' } },
  })
}
