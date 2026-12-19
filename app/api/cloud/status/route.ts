import { jsonError, jsonOk } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in to inspect cloud readiness.', 401)
    const limited = await durableRateLimitResponse(`cloud:status:${user.id}`, 30, 60)
    if (limited) return limited
    const { data, error } = await supabase.rpc('recalliq_cloud_readiness')
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      return jsonError('CLOUD_STATUS_UNAVAILABLE', 'The active RecallIQ schema has not been prepared for the application backend.', 503)
    }
    const probe = data as Record<string, unknown>
    const configured = (value: string | undefined) => Boolean(value?.trim())
    return jsonOk({
      schemaReady: probe.schemaReady === true,
      rlsReady: probe.rlsReady === true,
      functionsReady: probe.functionsReady === true,
      schemaProbeAvailable: probe.schemaProbeAvailable === true,
      schemaVersion: typeof probe.schemaVersion === 'string' ? probe.schemaVersion : null,
      tables: probe.tables && typeof probe.tables === 'object' ? probe.tables : {},
      functions: probe.functions && typeof probe.functions === 'object' ? probe.functions : {},
      rowLevelSecurity: probe.rowLevelSecurity && typeof probe.rowLevelSecurity === 'object' ? probe.rowLevelSecurity : {},
      integrations: {
        supabaseServiceRole: configured(process.env.SUPABASE_SECRET_KEY) || configured(process.env.SUPABASE_SERVICE_ROLE_KEY),
        hindsightCredentials: configured(process.env.HINDSIGHT_API_KEY) && process.env.HINDSIGHT_ENABLE_TENANT_MEMORY === 'true',
        memoryWorkerToken: Boolean(process.env.MEMORY_WORKER_TOKEN && Buffer.byteLength(process.env.MEMORY_WORKER_TOKEN, 'utf8') >= 32),
        geminiApiKey: configured(process.env.GEMINI_API_KEY),
        geminiModelConfigured: configured(process.env.GEMINI_MODEL),
      },
      workerScheduling: 'not_verifiable_from_application_environment',
    })
  } catch {
    return jsonError('CLOUD_STATUS_UNAVAILABLE', 'Cloud readiness could not be checked.', 503)
  }
}
