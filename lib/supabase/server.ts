import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

function getPublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Supabase public server configuration is missing.')
  return { url, key }
}

/** Cookie-bound client. All database operations remain subject to the caller JWT and RLS. */
export async function createSupabaseServerClient() {
  const { url, key } = getPublicConfig()
  const cookieStore = await cookies()

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: 'lax',
              secure: process.env.NODE_ENV === 'production',
              path: '/',
            })
          }
        } catch {
          // A Server Component cannot write cookies. Route Handlers can.
        }
      },
    },
  })
}
