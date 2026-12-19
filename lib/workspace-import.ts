import type { CommitmentRecord, CustomerRecord, RecordRow, Tone, TroubleshootingAttempt } from '@/lib/demo-data'
import { normalizeVerificationClaim, reconcileCustomerCaseCounts } from '@/lib/metrics'
import { isValidIsoInstant } from '@/lib/iso-time'
import { isAuditEvent, type AuditEvent } from '@/lib/audit'
import { isConflictReviewDecision } from '@/lib/contradiction-review'
import { normalizeCommitmentCustomerReferences, normalizeRecordCustomerReferences } from '@/lib/workspace-transactions'

export type WorkspaceSnapshot = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
  auditEvents: AuditEvent[]
}

export type WorkspaceImportResult =
  | { ok: true; snapshot: WorkspaceSnapshot; counts: { customers: number; records: number; commitments: number; auditEvents: number } }
  | { ok: false; reason: string }

const MAX_IMPORT_BYTES = 5_000_000
const MAX_CUSTOMERS = 500
const MAX_RECORDS = 2_000
const MAX_COMMITMENTS = 2_000
const MAX_AUDIT_EVENTS = 500

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isText(value: unknown, max: number, required = false): value is string {
  return typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0)
}

function isTone(value: unknown): value is Tone {
  return value === 'sage' || value === 'brass' || value === 'copper' || value === 'neutral'
}

function isCustomer(value: unknown): value is CustomerRecord {
  if (!isObject(value)) return false
  return isText(value.name, 120, true)
    && isText(value.initials, 8, true)
    && isText(value.tier, 60)
    && isText(value.cases, 80)
    && isText(value.health, 60)
    && isText(value.last, 100)
    && isText(value.owner, 120, true)
    && isTone(value.tone)
    && (value.email === undefined || isText(value.email, 254))
    && (value.phone === undefined || isText(value.phone, 40))
}

function isTroubleshootingAttempt(value: unknown): value is TroubleshootingAttempt {
  if (!isObject(value)) return false
  const evidenceValid = value.evidenceRefs === undefined || (Array.isArray(value.evidenceRefs) && value.evidenceRefs.length <= 10 && value.evidenceRefs.every((source) => isText(source, 300, true)))
  return isText(value.id, 100, true)
    && isValidIsoInstant(value.at)
    && isText(value.actor, 120, true)
    && isText(value.action, 240, true)
    && ['attempted', 'failed', 'unverified'].includes(String(value.outcome))
    && isText(value.detail, 1_000)
    && evidenceValid
}

function isRecord(value: unknown): value is RecordRow {
  if (!isObject(value)) return false
  const proofValid = value.proofLevel === undefined || (Number.isInteger(value.proofLevel) && Number(value.proofLevel) >= 0 && Number(value.proofLevel) <= 4)
  const resolutionProofValid = value.resolutionProofStatus === undefined || ['suggested', 'attempted', 'failed', 'unverified', 'verified'].includes(String(value.resolutionProofStatus))
  const sourcesValid = value.sources === undefined || (Array.isArray(value.sources) && value.sources.length <= 20 && value.sources.every((source) => isText(source, 500)))
  const timestampValid = value.updatedAt === undefined || (isText(value.updatedAt, 64) && Number.isFinite(Date.parse(value.updatedAt)))
  const confirmationValid = (value.proofConfirmedBy === undefined || value.proofConfirmedBy === null || isText(value.proofConfirmedBy, 120))
    && (value.proofConfirmedAt === undefined || value.proofConfirmedAt === null || (isText(value.proofConfirmedAt, 64) && Number.isFinite(Date.parse(value.proofConfirmedAt))))
  const attemptsValid = value.attempts === undefined || (Array.isArray(value.attempts) && value.attempts.length <= 100 && value.attempts.every(isTroubleshootingAttempt))
  const conflictReviewsValid = value.conflictReviews === undefined || (Array.isArray(value.conflictReviews) && value.conflictReviews.length <= 20 && value.conflictReviews.every(isConflictReviewDecision)
    && !duplicates(value.conflictReviews, (review) => review.id)
    && value.conflictReviews.every((review) => review.selectedSourceRef === undefined || (Array.isArray(value.sources) && value.sources.some((source) => source === review.selectedSourceRef))))
  return isText(value.id, 80, true)
    && isText(value.title, 240, true)
    && isText(value.customer, 120, true)
    && isText(value.detail, 2_000)
    && isText(value.owner, 120, true)
    && isText(value.status, 80, true)
    && isText(value.date, 100)
    && isTone(value.tone)
    && proofValid
    && resolutionProofValid
    && sourcesValid
    && timestampValid
    && confirmationValid
    && attemptsValid
    && conflictReviewsValid
}

function isCommitment(value: unknown): value is CommitmentRecord {
  if (!isObject(value)) return false
  const dueValid = value.dueAt === undefined || (isText(value.dueAt, 64) && isValidIsoInstant(value.dueAt))
  const approvalStatusValid = value.approvalStatus === undefined || ['pending', 'approved', 'rejected'].includes(String(value.approvalStatus))
  const approvalActorValid = value.approvalActor === undefined || isText(value.approvalActor, 120, true)
  const approvalAtValid = value.approvalAt === undefined || (isText(value.approvalAt, 64) && isValidIsoInstant(value.approvalAt))
  const approvalNoteValid = value.approvalNote === undefined || isText(value.approvalNote, 500)
  const normalizedStatus = String(value.status).trim().toLowerCase()
  const pendingStateValid = value.approvalStatus !== 'pending' || /^(awaiting approval|awaiting review|pending approval)$/.test(normalizedStatus)
  const decided = value.approvalStatus === 'approved' || value.approvalStatus === 'rejected'
  const decisionMetadataValid = !decided || (approvalActorValid && typeof value.approvalActor === 'string' && Boolean(value.approvalActor.trim()) && approvalAtValid && typeof value.approvalAt === 'string')
  const hasApprovalMetadata = value.approvalActor !== undefined || value.approvalAt !== undefined || value.approvalNote !== undefined
  const undecidedMetadataValid = value.approvalStatus !== undefined || !hasApprovalMetadata
  const pendingMetadataValid = value.approvalStatus !== 'pending' || !hasApprovalMetadata
  const rejectedStateValid = value.approvalStatus !== 'rejected' || (/^(cancelled|canceled)$/.test(normalizedStatus) && typeof value.approvalNote === 'string' && value.approvalNote.trim().length >= 8)
  const approvedStateValid = value.approvalStatus !== 'approved' || !/^(awaiting approval|awaiting review|pending approval)$/.test(normalizedStatus)
  return isText(value.promise, 240, true)
    && isText(value.customer, 120, true)
    && isText(value.owner, 120, true)
    && isText(value.due, 100, true)
    && isText(value.status, 80, true)
    && isTone(value.tone)
    && dueValid && approvalStatusValid && approvalActorValid && approvalAtValid && approvalNoteValid
    && pendingStateValid && decisionMetadataValid && undecidedMetadataValid && pendingMetadataValid && rejectedStateValid && approvedStateValid
}

function sanitizeCustomer(value: CustomerRecord): CustomerRecord {
  return {
    name: value.name.trim(),
    initials: value.initials.trim(),
    tier: value.tier,
    cases: value.cases,
    health: value.health,
    tone: value.tone,
    last: value.last,
    owner: value.owner.trim(),
    ...(value.email !== undefined ? { email: value.email } : {}),
    ...(value.phone !== undefined ? { phone: value.phone } : {}),
  }
}

function sanitizeRecord(value: RecordRow): RecordRow {
  const sanitized: RecordRow = {
    id: value.id.trim(),
    title: value.title,
    customer: value.customer.trim(),
    detail: value.detail,
    owner: value.owner.trim(),
    status: value.status,
    tone: value.tone,
    date: value.date,
    ...(value.updatedAt !== undefined ? { updatedAt: value.updatedAt } : {}),
    ...(value.proofLevel !== undefined ? { proofLevel: value.proofLevel } : {}),
    ...(value.resolutionProofStatus !== undefined ? { resolutionProofStatus: value.resolutionProofStatus } : {}),
    ...(typeof value.proofConfirmedBy === 'string' ? { proofConfirmedBy: value.proofConfirmedBy.trim() } : value.proofConfirmedBy === null ? { proofConfirmedBy: null } : {}),
    ...(value.proofConfirmedAt !== undefined ? { proofConfirmedAt: value.proofConfirmedAt } : {}),
    ...(value.attempts !== undefined ? { attempts: value.attempts.map((attempt) => ({ ...attempt, id: attempt.id.trim(), actor: attempt.actor.trim(), action: attempt.action.trim(), ...(attempt.evidenceRefs ? { evidenceRefs: [...attempt.evidenceRefs] } : {}) })) } : {}),
    ...(value.sources !== undefined ? { sources: [...value.sources] } : {}),
    ...(value.conflictReviews !== undefined ? { conflictReviews: value.conflictReviews.map((review) => ({ ...review })) } : {}),
  }
  return normalizeVerificationClaim(sanitized)
}

function sanitizeCommitment(value: CommitmentRecord): CommitmentRecord {
  return {
    promise: value.promise.trim(),
    customer: value.customer.trim(),
    owner: value.owner.trim(),
    due: value.due,
    ...(value.dueAt !== undefined ? { dueAt: value.dueAt } : {}),
    status: value.status,
    tone: value.tone,
    ...(value.approvalStatus !== undefined ? { approvalStatus: value.approvalStatus } : {}),
    ...(value.approvalActor !== undefined ? { approvalActor: value.approvalActor.trim() } : {}),
    ...(value.approvalAt !== undefined ? { approvalAt: value.approvalAt } : {}),
    ...(value.approvalNote !== undefined ? { approvalNote: value.approvalNote } : {}),
  }
}

function sanitizeAuditEvent(value: AuditEvent): AuditEvent {
  return {
    id: value.id.trim(),
    at: value.at,
    actor: value.actor.trim(),
    action: value.action.trim(),
    entityType: value.entityType,
    entityId: value.entityId.trim(),
    summary: value.summary,
    severity: value.severity,
  }
}

function duplicates<T>(values: T[], key: (value: T) => string): boolean {
  const seen = new Set<string>()
  for (const value of values) {
    const normalized = key(value).trim().toLocaleLowerCase()
    if (!normalized || seen.has(normalized)) return true
    seen.add(normalized)
  }
  return false
}

/** Validate, canonicalise and reconcile an imported browser-local JSON snapshot. */
export function validateWorkspaceImport(json: string): WorkspaceImportResult {
  if (typeof json !== 'string' || json.length === 0) return { ok: false, reason: 'The selected file is empty.' }
  if (json.length > MAX_IMPORT_BYTES) return { ok: false, reason: 'The JSON file exceeds the 5 MB import limit.' }

  let parsed: unknown
  try {
    parsed = JSON.parse(json) as unknown
  } catch {
    return { ok: false, reason: 'The file is not valid JSON. Export a HEILOS IQ workspace snapshot and try again.' }
  }
  if (!isObject(parsed)) return { ok: false, reason: 'The JSON root must be an object.' }
  if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.records) || !Array.isArray(parsed.commitments)) {
    return { ok: false, reason: 'The snapshot must contain customers, records and commitments arrays.' }
  }
  if (parsed.customers.length > MAX_CUSTOMERS || parsed.records.length > MAX_RECORDS || parsed.commitments.length > MAX_COMMITMENTS) {
    return { ok: false, reason: 'The snapshot exceeds the workspace record limits.' }
  }
  if (parsed.auditEvents !== undefined && !Array.isArray(parsed.auditEvents)) {
    return { ok: false, reason: 'The auditEvents property must be an array when present.' }
  }
  const auditValues = Array.isArray(parsed.auditEvents) ? parsed.auditEvents : []
  if (auditValues.length > MAX_AUDIT_EVENTS) return { ok: false, reason: 'The snapshot contains more than 500 activity events.' }

  if (!parsed.customers.every(isCustomer)) return { ok: false, reason: 'One or more customer records have invalid or oversized fields.' }
  if (!parsed.records.every(isRecord)) return { ok: false, reason: 'One or more case records have invalid fields, timestamps or proof levels.' }
  if (!parsed.commitments.every(isCommitment)) return { ok: false, reason: 'One or more commitments have invalid fields or deadlines.' }
  if (!auditValues.every(isAuditEvent)) return { ok: false, reason: 'One or more activity events are invalid.' }

  // Copy only recognised fields. Imported JSON is untrusted data; never carry
  // arbitrary properties (including prototype-sensitive names) into app state.
  const customers = (parsed.customers as CustomerRecord[]).map(sanitizeCustomer)
  const records = (parsed.records as RecordRow[]).map(sanitizeRecord)
  const commitments = (parsed.commitments as CommitmentRecord[]).map(sanitizeCommitment)
  const auditEvents = auditValues.map((event) => sanitizeAuditEvent(event as AuditEvent))

  if (duplicates(customers, (item) => item.name)) return { ok: false, reason: 'Customer names must be unique (case-insensitive).' }
  if (duplicates(records, (item) => item.id)) return { ok: false, reason: 'Case identifiers must be unique (case-insensitive).' }
  if (duplicates(commitments, (item) => `${item.customer}\u0000${item.promise}`)) return { ok: false, reason: 'Commitments must have unique customer-and-promise pairs.' }
  if (duplicates(auditEvents, (item) => item.id)) return { ok: false, reason: 'Activity event identifiers must be unique.' }

  const canonicalRecords = normalizeRecordCustomerReferences(customers, records)
  const canonicalCommitments = normalizeCommitmentCustomerReferences(customers, commitments)
  if (canonicalRecords.length !== records.length) return { ok: false, reason: 'At least one case references a customer that does not exist in this snapshot.' }
  if (canonicalCommitments.length !== commitments.length) return { ok: false, reason: 'At least one commitment references a customer that does not exist in this snapshot.' }

  const reconciledCustomers = reconcileCustomerCaseCounts(customers, canonicalRecords)
  return {
    ok: true,
    snapshot: {
      customers: reconciledCustomers,
      records: canonicalRecords,
      commitments: canonicalCommitments,
      auditEvents: [...auditEvents].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    },
    counts: {
      customers: reconciledCustomers.length,
      records: canonicalRecords.length,
      commitments: canonicalCommitments.length,
      auditEvents: auditEvents.length,
    },
  }
}
