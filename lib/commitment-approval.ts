import type { CommitmentRecord } from '@/lib/demo-data'
import { isValidIsoInstant } from '@/lib/iso-time'

export type CommitmentApprovalState = 'pending' | 'approved' | 'rejected'
export type CommitmentApprovalDecision = 'approve' | 'reject'

export type CommitmentApprovalResult =
  | { ok: true; value: CommitmentRecord }
  | { ok: false; reason: 'not-pending' | 'missing-reviewer' | 'invalid-time' | 'missing-rejection-reason' | 'invalid-reason' }

/** Old snapshots with an Awaiting review label are treated as pending, never as approved. */
export function getCommitmentApprovalState(item: Pick<CommitmentRecord, 'status' | 'approvalStatus'>): CommitmentApprovalState {
  if (item.approvalStatus === 'approved' || item.approvalStatus === 'rejected' || item.approvalStatus === 'pending') {
    return item.approvalStatus
  }
  return /^(awaiting review|awaiting approval|pending approval)$/i.test(item.status.trim()) ? 'pending' : 'approved'
}

export function isCommitmentApprovalPending(item: Pick<CommitmentRecord, 'status' | 'approvalStatus'>): boolean {
  return getCommitmentApprovalState(item) === 'pending'
}


/** All new promises are candidates. Client-supplied reviewer data and state are never trusted. */
export function asPendingCommitment(candidate: CommitmentRecord): CommitmentRecord {
  const { approvalActor: _actor, approvalAt: _at, approvalNote: _note, ...fields } = candidate
  return { ...fields, status: 'Awaiting approval', approvalStatus: 'pending' }
}

/** Detail edits cannot mutate the approval decision or revive a rejected suggestion. */
export function canEditCommitmentDetails(item: Pick<CommitmentRecord, 'status' | 'approvalStatus'>): boolean {
  return getCommitmentApprovalState(item) === 'approved'
}

export function containsApprovalDecisionFields(changes: Partial<CommitmentRecord>): boolean {
  return ['approvalStatus', 'approvalActor', 'approvalAt', 'approvalNote'].some((field) =>
    Object.prototype.hasOwnProperty.call(changes, field),
  )
}

/** Explicit, attributable transition. Generic commitment edits must not change approval metadata. */
export function transitionCommitmentApproval(
  item: CommitmentRecord,
  decision: CommitmentApprovalDecision,
  reviewer: string,
  reviewedAt: string,
  reason = '',
): CommitmentApprovalResult {
  if (getCommitmentApprovalState(item) !== 'pending') return { ok: false, reason: 'not-pending' }
  const actor = reviewer.trim()
  if (actor.length < 2 || actor.length > 120) return { ok: false, reason: 'missing-reviewer' }
  if (!isValidIsoInstant(reviewedAt)) return { ok: false, reason: 'invalid-time' }
  const note = reason.trim()
  if (note.length > 500) return { ok: false, reason: 'invalid-reason' }
  if (decision === 'reject' && note.length < 8) return { ok: false, reason: 'missing-rejection-reason' }

  const { approvalNote: _previousNote, ...base } = item
  return {
    ok: true,
    value: {
      ...base,
      status: decision === 'approve' ? 'Open' : 'Cancelled',
      tone: decision === 'approve' ? 'brass' : 'neutral',
      approvalStatus: decision === 'approve' ? 'approved' : 'rejected',
      approvalActor: actor,
      approvalAt: reviewedAt,
      ...(note ? { approvalNote: note } : {}),
    },
  }
}
