import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Render liveness probe only. Keep this endpoint independent of external
 * providers so a temporary Supabase, Gemini or Hindsight outage does not cause
 * the hosting platform to recycle a healthy application process.
 *
 * Detailed cloud readiness is authenticated separately by /api/cloud/status.
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    status: 'ok',
    service: 'heilos-iq',
    timestamp: new Date().toISOString(),
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
