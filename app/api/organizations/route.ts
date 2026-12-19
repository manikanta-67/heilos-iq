import type { NextRequest } from 'next/server'
import { cleanText, jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { safeDatabaseError } from '@/lib/server/api-guards'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'
import { parseTimezoneField } from '@/lib/server/api-validation.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in to view organisations.', 401)
    const limited = await durableRateLimitResponse(`organisations:list:${user.id}`, 60, 60)
    if (limited) return limited

    const memberships = await supabase.from('organisation_members')
      .select('organisation_id,role').eq('user_id', user.id).limit(100)
    if (memberships.error) return jsonError('ORGANISATIONS_UNAVAILABLE', 'Organisations could not be loaded.', 503)
    const ids = (memberships.data ?? []).map((item: { organisation_id: string }) => item.organisation_id)
    if (!ids.length) return jsonOk({ organizations: [] })

    const result = await supabase.from('organisations')
      .select('id,name,slug,timezone,created_at').in('id', ids)
      .order('created_at', { ascending: true }).limit(100)
    if (result.error) return jsonError('ORGANISATIONS_UNAVAILABLE', 'Organisations could not be loaded.', 503)
    const roleById = new Map((memberships.data ?? []).map((item: { organisation_id: string; role: string }) => [item.organisation_id, item.role]))
    const organizations = (result.data ?? []).map((item: { id: string; name: string; slug: string; timezone: string }) => ({
      id: item.id, name: item.name, slug: item.slug, timezone: item.timezone,
      role: roleById.get(item.id) ?? 'viewer',
    }))
    return jsonOk({ organizations })
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The cloud service is not configured.', 503)
  }
}

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request, 8_192)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
  const name = cleanText(body.name, 120)
  const timezoneResult = parseTimezoneField(body.timezone)
  const timezone = timezoneResult.value
  const idempotencyKey = cleanText(body.idempotencyKey, 128)
  if (!name || name.length < 2 || !timezoneResult.valid || !timezone || !idempotencyKey || idempotencyKey.length < 16) {
    return jsonError('INVALID_ORGANIZATION', 'Enter an organisation name and a valid idempotency key.', 400)
  }
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in before creating an organisation.', 401)
    const limited = await durableRateLimitResponse(`organisation:create:${user.id}`, 5, 3600)
    if (limited) return limited
    const { data, error } = await supabase.rpc('recalliq_create_organisation', {
      p_name: name, p_timezone: timezone, p_idempotency_key: idempotencyKey,
    })
    if (error) {
      const safe = safeDatabaseError(error)
      return jsonError(safe.code, safe.message, safe.status)
    }
    const organizationId = typeof data === 'string' ? data : ''
    if (!organizationId) return jsonError('ORGANIZATION_CREATE_UNCONFIRMED', 'The organisation operation did not return a confirmed identifier.', 503)
    return jsonOk({ organizationId }, 201)
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The organisation could not be created because the cloud service is unavailable.', 503)
  }
}
