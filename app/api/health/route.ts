import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'heilos-iq',
    timestamp: new Date().toISOString(),
    integrations: {
      neonAuthConfigured: Boolean(process.env.NEON_AUTH_BASE_URL),
      databaseConfigured: Boolean(process.env.DATABASE_URL),
    },
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
