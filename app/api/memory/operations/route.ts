import type { NextRequest } from 'next/server'
import { jsonError, jsonOk, isUuid } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const organizationId = request.nextUrl.searchParams.get('organizationId')
  if (!isUuid(organizationId)) return jsonError('INVALID_ORGANIZATION', 'A valid organisation identifier is required.', 400)
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in to view memory operations.', 401)
    const limited = await durableRateLimitResponse(`memory-operations:list:${user.id}:${organizationId}`, 60, 60)
    if (limited) return limited
    const membership = await supabase.from('organisation_members').select('role')
      .eq('organisation_id', organizationId).eq('user_id', user.id).maybeSingle()
    if (membership.error || !membership.data) return jsonError('ORGANIZATION_NOT_FOUND', 'The organisation could not be found.', 404)

    const admin = createSupabaseAdminClient()
    const { data, error } = await admin.from('recalliq_hindsight_outbox')
      .select('id,organisation_id,message_id,status,attempt_count,available_at,last_error_code,created_at,completed_at')
      .eq('organisation_id', organizationId).order('created_at', { ascending: false }).limit(100)
    if (error) return jsonError('MEMORY_OPERATIONS_UNAVAILABLE', 'Memory operation status could not be loaded.', 503)
    const operations = (data ?? []).map((row: Record<string, unknown>) => ({
      id: row.id,
      organization_id: row.organisation_id,
      operation_type: 'retain',
      source_type: 'message',
      source_record_id: row.message_id,
      status: row.status,
      attempt_count: row.attempt_count,
      next_attempt_at: row.available_at,
      last_error_code: row.last_error_code,
      created_at: row.created_at,
      completed_at: row.completed_at,
    }))
    return jsonOk({ operations })
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The memory operation service is unavailable.', 503)
  }
}
