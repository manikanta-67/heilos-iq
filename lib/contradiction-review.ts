import type { ConflictReviewDecision, ConflictReviewOutcome, RecordRow } from '@/lib/demo-data'
import { isValidIsoInstant } from '@/lib/iso-time'

export type ConflictReviewInput = {
  outcome: ConflictReviewOutcome
  reviewer: string
  rationale: string
  selectedSourceRef?: string
  reviewedAt: string
}

export type ConflictReviewResult =
  | { ok: true; record: RecordRow; decision: ConflictReviewDecision }
  | { ok: false; reason: string }

const MAX_HISTORY = 20

/**
 * Record an attributable, reasoned conflict decision without deleting the original
 * case or source references. This is a local-demo workflow; production RBAC and
 * append-only audit must still be enforced server-side.
 */
export function applyConflictReview(record: RecordRow, input: ConflictReviewInput): ConflictReviewResult {
  if (!isConflictReviewOutcome(input.outcome)) {
    return { ok: false, reason: 'Select one of the supported conflict review decisions.' }
  }
  if (!/conflict|dispute|under review/i.test(record.status) || /resolved after review/i.test(record.status)) {
    return { ok: false, reason: 'This case is not in an open conflict-review state.' }
  }

  const reviewer = input.reviewer.trim().replace(/\s+/g, ' ')
  const rationale = input.rationale.trim()
  if (reviewer.length < 2 || reviewer.length > 120) {
    return { ok: false, reason: 'Enter the name of the human reviewer (2–120 characters).' }
  }
  if (!isValidIsoInstant(input.reviewedAt)) {
    return { ok: false, reason: 'The review timestamp must be an explicit ISO timestamp.' }
  }
  if (rationale.length < 8 || rationale.length > 1_000) {
    return { ok: false, reason: 'Provide a review rationale of at least 8 characters.' }
  }

  const selectedSourceRef = input.selectedSourceRef?.trim()
  const requiresSource = input.outcome === 'superseded' || input.outcome === 'not-a-conflict'
  if (requiresSource && (!selectedSourceRef || !(record.sources ?? []).some((source) => source.trim() === selectedSourceRef))) {
    return { ok: false, reason: 'Select an existing source reference that supports this decision.' }
  }

  const history = Array.isArray(record.conflictReviews) ? record.conflictReviews : []
  const timestamp = new Date(input.reviewedAt).toISOString()
  const decision: ConflictReviewDecision = {
    id: `CR-${Date.parse(timestamp).toString(36)}-${history.length + 1}`,
    outcome: input.outcome,
    reviewer,
    reviewedAt: timestamp,
    rationale,
    ...(selectedSourceRef ? { selectedSourceRef } : {}),
  }

  const statusByOutcome: Record<ConflictReviewOutcome, string> = {
    superseded: 'Resolved after review',
    'not-a-conflict': 'Resolved after review',
    'confirmed-conflict': 'Conflict confirmed — escalation required',
    'insufficient-evidence': 'Under review',
  }
  const toneByOutcome: Record<ConflictReviewOutcome, RecordRow['tone']> = {
    superseded: 'sage',
    'not-a-conflict': 'sage',
    'confirmed-conflict': 'copper',
    'insufficient-evidence': 'brass',
  }

  return {
    ok: true,
    decision,
    record: {
      ...record,
      status: statusByOutcome[input.outcome],
      tone: toneByOutcome[input.outcome],
      conflictReviews: [...history, decision].slice(-MAX_HISTORY),
    },
  }
}

export function isConflictReviewOutcome(value: unknown): value is ConflictReviewOutcome {
  return value === 'superseded' || value === 'not-a-conflict' || value === 'confirmed-conflict' || value === 'insufficient-evidence'
}

export function isConflictReviewDecision(value: unknown): value is ConflictReviewDecision {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  const requiresSource = item.outcome === 'superseded' || item.outcome === 'not-a-conflict'
  const validSource = item.selectedSourceRef === undefined
    ? !requiresSource
    : typeof item.selectedSourceRef === 'string' && item.selectedSourceRef.trim().length > 0 && item.selectedSourceRef.length <= 500
  return typeof item.id === 'string' && item.id.trim().length > 0 && item.id.length <= 120
    && isConflictReviewOutcome(item.outcome)
    && typeof item.reviewer === 'string' && item.reviewer.trim().length >= 2 && item.reviewer.length <= 120
    && typeof item.reviewedAt === 'string' && isValidIsoInstant(item.reviewedAt)
    && typeof item.rationale === 'string' && item.rationale.trim().length >= 8 && item.rationale.length <= 1_000
    && validSource
}
