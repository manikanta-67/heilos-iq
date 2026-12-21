import 'server-only'
import { createClient } from '@neon/neon-js/supabase'
import { cookies } from 'next/headers'

/**
 * Supabase-compatible Neon client. The adapter reads the Managed Better Auth
 * session from the incoming HttpOnly cookies and forwards the resulting JWT
 * to the Neon Data API. All caller-facing queries remain subject to RLS.
 */
export async function createSupabaseServerClient() {
  const authUrl = process.env.NEON_AUTH_BASE_URL?.trim()
  const dataApiUrl = process.env.NEON_DATA_API_URL?.trim()
  if (!authUrl || !dataApiUrl) {
    throw new Error('Neon Auth and Data API server configuration is missing.')
  }

  const cookieStore = await cookies()
  const cookieHeader = cookieStore.getAll()
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ')

  return createClient({
    auth: {
      url: authUrl,
      fetchOptions: {
        headers: cookieHeader ? { Cookie: cookieHeader } : {},
      },
    },
    dataApi: { url: dataApiUrl },
  })
}
