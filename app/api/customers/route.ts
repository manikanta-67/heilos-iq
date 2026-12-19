import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { cleanText, isUuid, jsonError, jsonOk, readJsonBody, requireSameOrigin } from '@/lib/server/http'
import { getAuthenticatedContext } from '@/lib/server/auth'
import { durableRateLimitResponse } from '@/lib/server/rate-limit'
import { safeDatabaseError } from '@/lib/server/api-guards'
import { parseOptionalEmail, parseOptionalPhone } from '@/lib/server/api-validation.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type CustomerRow = { id: string; organisation_id: string; full_name: string; email: string | null; phone: string | null; created_at: string }
function toCloudCustomer(row: CustomerRow) {
  return { id: row.id, organization_id: row.organisation_id, display_name: row.full_name, email: row.email, phone: row.phone, created_at: row.created_at }
}

export async function GET(request: NextRequest) {
  const organizationId = request.nextUrl.searchParams.get('organizationId')
  if (!isUuid(organizationId)) return jsonError('INVALID_ORGANIZATION', 'A valid organisation identifier is required.', 400)
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in to view customers.', 401)
    const limited = await durableRateLimitResponse(`customers:list:${user.id}:${organizationId}`, 90, 60)
    if (limited) return limited
    const { data, error } = await supabase.from('customers')
      .select('id,organisation_id,full_name,email,phone,created_at')
      .eq('organisation_id', organizationId)
      .order('created_at', { ascending: false }).limit(200)
    if (error) return jsonError('CUSTOMERS_UNAVAILABLE', 'Customer records could not be loaded.', 503)
    return jsonOk({ customers: ((data ?? []) as CustomerRow[]).map(toCloudCustomer) })
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The customer service is unavailable.', 503)
  }
}

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403)
  const body = await readJsonBody(request, 8_192)
  if (!body) return jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400)
  const organizationId = body.organizationId
  const displayName = cleanText(body.displayName, 200)
  const parsedEmail = parseOptionalEmail(body.email)
  const parsedPhone = parseOptionalPhone(body.phone)
  const email = parsedEmail.value
  const phone = parsedPhone.value
  if (!isUuid(organizationId) || !displayName || !parsedEmail.valid || !parsedPhone.valid
      || (body.idempotencyKey !== undefined && (!cleanText(body.idempotencyKey, 128) || String(body.idempotencyKey).length < 16))) {
    return jsonError('INVALID_CUSTOMER', 'Enter a valid organisation, customer name, email and phone.', 400)
  }
  try {
    const { supabase, user } = await getAuthenticatedContext()
    if (!user) return jsonError('UNAUTHENTICATED', 'Sign in before creating a customer.', 401)
    const limited = await durableRateLimitResponse(`customer:create:${user.id}`, 30, 60)
    if (limited) return limited
    const suppliedKey = cleanText(body.idempotencyKey, 128)
    // The unchanged Alpha 9 UI does not send a customer idempotency key. A
    // short deterministic server key makes a rapid network retry replay-safe.
    const fallbackKey = createHash('sha256').update([
      user.id, organizationId, displayName, email ?? '', phone ?? '', Math.floor(Date.now() / 30_000),
    ].join('\u0000')).digest('hex')
    const { data, error } = await supabase.rpc('recalliq_create_customer', {
      p_organisation_id: organizationId,
      p_full_name: displayName,
      p_email: email,
      p_phone: phone,
      p_idempotency_key: suppliedKey && suppliedKey.length >= 16 ? suppliedKey : fallbackKey,
    })
    if (error || typeof data !== 'string') {
      if (error) {
        const safe = safeDatabaseError(error)
        return jsonError(safe.code, safe.message, safe.status)
      }
      return jsonError('CUSTOMER_CREATE_UNCONFIRMED', 'The customer operation did not return a confirmed identifier.', 503)
    }
    const { data: row, error: readError } = await supabase.from('customers')
      .select('id,organisation_id,full_name,email,phone,created_at')
      .eq('organisation_id', organizationId).eq('id', data).maybeSingle()
    if (readError || !row) return jsonError('CUSTOMER_CREATE_UNCONFIRMED', 'The customer was saved but could not be reloaded.', 503)
    return jsonOk({ customer: toCloudCustomer(row as CustomerRow) }, 201)
  } catch {
    return jsonError('CLOUD_UNAVAILABLE', 'The customer service is unavailable.', 503)
  }
}
