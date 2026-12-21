import { NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Dependency readiness probe; deliberately separate from Render liveness. */
export async function GET() {
  const authConfigured = Boolean(process.env.NEON_AUTH_BASE_URL?.trim())
  const dataApiConfigured = Boolean(process.env.NEON_DATA_API_URL?.trim())
  const cookieSecretConfigured = Boolean(process.env.NEON_AUTH_COOKIE_SECRET
    && Buffer.byteLength(process.env.NEON_AUTH_COOKIE_SECRET, 'utf8') >= 32)
  const databaseUrl = process.env.DATABASE_URL?.trim()

  if (!authConfigured || !dataApiConfigured || !cookieSecretConfigured || !databaseUrl) {
    return NextResponse.json({
      ok: false,
      code: 'NEON_CONFIGURATION_INCOMPLETE',
      integrations: { authConfigured, dataApiConfigured, cookieSecretConfigured, databaseConfigured: Boolean(databaseUrl) },
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const sql = neon(databaseUrl)
    const rows = await sql.query('SELECT 1 AS connected', []) as Array<{ connected: number }>
    const databaseConnected = rows[0]?.connected === 1
    return NextResponse.json({
      ok: databaseConnected,
      service: 'heilos-iq',
      integrations: { authConfigured, dataApiConfigured, cookieSecretConfigured, databaseConfigured: true, databaseConnected },
    }, { status: databaseConnected ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({
      ok: false,
      code: 'NEON_DATABASE_UNAVAILABLE',
      integrations: { authConfigured, dataApiConfigured, cookieSecretConfigured, databaseConfigured: true, databaseConnected: false },
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
