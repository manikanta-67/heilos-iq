import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Liveness endpoint for Render. Keep independent of database/auth uptime. */
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'heilos-iq',
    timestamp: new Date().toISOString(),
    integrations: {
      neonAuthConfigured: Boolean(process.env.NEON_AUTH_BASE_URL),
      neonDataApiConfigured: Boolean(process.env.NEON_DATA_API_URL),
      databaseConfigured: Boolean(process.env.DATABASE_URL),
      cookieSecretConfigured: Boolean(process.env.NEON_AUTH_COOKIE_SECRET
        && Buffer.byteLength(process.env.NEON_AUTH_COOKIE_SECRET, 'utf8') >= 32),
    },
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
