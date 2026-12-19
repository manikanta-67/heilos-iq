import type { NextRequest } from 'next/server'
import { jsonError } from '@/lib/server/http'

/** Legacy helper retained for callers that need an explicit Origin header. */
export function rejectCrossOrigin(request: NextRequest) {
  return request.headers.get('origin') ? null : jsonError('ORIGIN_REQUIRED', 'A same-origin browser request is required.', 403)
}

export function safeDatabaseError(error: unknown): { code: string; message: string; status: number } {
  const raw = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message.toLowerCase()
    : ''
  const errorCode = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''
  if (raw.includes('not_authorized') || raw.includes('permission denied') || raw.includes('row-level security') || errorCode === '42501') {
    return { code: 'NOT_AUTHORIZED', message: 'You are not allowed to perform this operation.', status: 403 }
  }
  if (raw.includes('customer_not_found') || raw.includes('ticket_conversation_mismatch') || raw.includes('no rows') || errorCode === 'P0002') {
    return { code: 'RECORD_NOT_FOUND', message: 'The requested record was not found in this organisation.', status: 404 }
  }
  if (raw.includes('idempotency_conflict') || raw.includes('duplicate key') || errorCode === '23505') {
    return { code: 'IDEMPOTENCY_CONFLICT', message: 'This request conflicts with an earlier operation. Refresh and try again.', status: 409 }
  }
  if (raw.includes('invalid_') || raw.includes('violates check constraint') || errorCode === '22023') {
    return { code: 'VALIDATION_FAILED', message: 'One or more submitted values are invalid.', status: 400 }
  }
  return { code: 'DATABASE_OPERATION_FAILED', message: 'The cloud database could not complete this operation.', status: 503 }
}

export async function authenticatedContext() {
  const { getAuthenticatedContext } = await import('@/lib/server/auth')
  return getAuthenticatedContext()
}
