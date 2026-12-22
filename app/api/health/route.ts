import { NextResponse } from 'next/server'
import { checkNeonConnection } from '@/lib/server/neon-admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const serverAuthUrl = process.env.NEON_AUTH_BASE_URL?.trim()
  const browserAuthUrl = process.env.NEXT_PUBLIC_NEON_AUTH_URL?.trim()
  const neonAuthConfigured = Boolean(serverAuthUrl && browserAuthUrl === serverAuthUrl
    && (process.env.NEON_AUTH_COOKIE_SECRET?.trim().length ?? 0) >= 32)
  const databaseConfigured = Boolean(process.env.DATABASE_URL?.trim())
  const dataApiConfigured = Boolean(process.env.NEON_DATA_API_URL?.trim())
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_MODEL?.trim())
  const hindsightDemoConfigured = Boolean(process.env.HINDSIGHT_API_KEY?.trim()
    && process.env.HINDSIGHT_DEMO_BANK_ID?.trim()
    && process.env.HINDSIGHT_DEMO_OPERATOR_TOKEN?.trim())

  let databaseReachable = false
  if (databaseConfigured) {
    try { databaseReachable = await checkNeonConnection() } catch { databaseReachable = false }
  }
  const coreReady = neonAuthConfigured && databaseConfigured && dataApiConfigured && databaseReachable

  return NextResponse.json({
    ok: true,
    service: 'heilos-iq',
    status: coreReady ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    integrations: {
      neonAuthConfigured,
      browserAuthUrlConfigured: Boolean(browserAuthUrl && browserAuthUrl === serverAuthUrl),
      databaseConfigured,
      databaseReachable,
      applicationSchemaReady: databaseReachable,
      dataApiConfigured,
      geminiConfigured,
      hindsightDemoConfigured,
      tenantMemoryEnabled: process.env.HINDSIGHT_ENABLE_TENANT_MEMORY === 'true',
    },
  }, {
    // This is a liveness endpoint for Render. A downstream outage should be
    // visible as degraded without causing an automatic restart loop.
    status: 200,
    headers: { 'Cache-Control': 'no-store', 'Pragma': 'no-cache' },
  })
}
