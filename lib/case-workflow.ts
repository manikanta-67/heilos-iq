import type { RecordRow } from '@/lib/demo-data'
import { isValidIsoInstant } from '@/lib/iso-time'
import { getRecordProofLevel, getResolutionProofStatus, isResolvedStatus, type ResolutionProofStatus } from '@/lib/metrics'

/** Closing a case records an operational state, never invented evidence. */
export function closeCaseChanges(record: RecordRow): Partial<RecordRow> {
  return {
    status: 'Closed',
    // Use the success colour only for independent confirmation. Closing an
    // operational case is not, by itself, proof that the customer outcome worked.
    tone: getRecordProofLevel(record) === 4 ? 'sage' : 'neutral',
    proofLevel: getRecordProofLevel(record),
    resolutionProofStatus: getResolutionProofStatus(record),
  }
}

/** Reopening invalidates the prior outcome's proof level for the active attempt. */
export function reopenCaseChanges(): Partial<RecordRow> {
  return { status: 'Open', tone: 'brass', proofLevel: 0, resolutionProofStatus: 'suggested', proofConfirmedBy: null, proofConfirmedAt: null }
}

/** A local reply reopens a resolved case and resets only its prior outcome proof. */
export function localReplyCaseChanges(record: RecordRow): Partial<RecordRow> {
  return {
    status: 'In progress',
    tone: 'brass',
    resolutionProofStatus: 'attempted',
    ...(isResolvedStatus(record.status) ? { proofLevel: 0 as const, proofConfirmedBy: null, proofConfirmedAt: null } : {}),
  }
}

export type ProofTransitionContext = {
  evidenceReferences?: string[]
  confirmedBy?: string
  confirmedAt?: string
}

export type ProofTransitionResult =
  | { ok: true; status: ResolutionProofStatus; confirmedBy?: string; confirmedAt?: string }
  | { ok: false; reason: string }

const ALLOWED_PROOF_TRANSITIONS: Record<ResolutionProofStatus, ResolutionProofStatus[]> = {
  suggested: ['attempted'],
  attempted: ['failed', 'unverified'],
  failed: ['attempted', 'unverified'],
  unverified: ['attempted', 'failed', 'verified'],
  // Verification is terminal until an explicit case reopen resets proof metadata.
  verified: [],
}

/** Domain guard for the five-stage ladder. This is not a substitute for server RBAC. */
export function transitionResolutionProof(
  current: ResolutionProofStatus,
  next: ResolutionProofStatus,
  context: ProofTransitionContext = {},
): ProofTransitionResult {
  if (!ALLOWED_PROOF_TRANSITIONS[current].includes(next)) {
    return { ok: false, reason: `Transition from ${current} to ${next} is not allowed.` }
  }
  if (next === 'verified') {
    const hasEvidence = Array.isArray(context.evidenceReferences)
      && context.evidenceReferences.some((reference) => typeof reference === 'string' && reference.trim().length > 0)
    if (!hasEvidence) return { ok: false, reason: 'Verification requires at least one supporting evidence reference.' }
    if (!context.confirmedBy?.trim()) return { ok: false, reason: 'Verification requires an identified human confirmer.' }
    if (!isValidIsoInstant(context.confirmedAt)) {
      return { ok: false, reason: 'Verification requires a valid confirmation timestamp.' }
    }
    return { ok: true, status: next, confirmedBy: context.confirmedBy.trim(), confirmedAt: new Date(context.confirmedAt).toISOString() }
  }
  return { ok: true, status: next }
}


/** Apply a validated proof transition and return a minimal case patch. */
export function applyResolutionProofTransition(
  record: RecordRow,
  next: ResolutionProofStatus,
  context: ProofTransitionContext = {},
): { ok: true; changes: Partial<RecordRow> } | { ok: false; reason: string } {
  const current = getResolutionProofStatus(record)
  const result = transitionResolutionProof(current, next, context)
  if (!result.ok) return result
  const proofLevel: Record<ResolutionProofStatus, 0 | 1 | 2 | 3 | 4> = {
    suggested: 0, attempted: 1, failed: 2, unverified: 3, verified: 4,
  }
  if (next === 'verified') {
    return {
      ok: true,
      changes: {
        resolutionProofStatus: 'verified',
        proofLevel: 4,
        proofConfirmedBy: result.confirmedBy ?? context.confirmedBy!.trim(),
        proofConfirmedAt: result.confirmedAt ?? new Date(context.confirmedAt!).toISOString(),
        status: 'Independently confirmed',
        tone: 'sage',
      },
    }
  }
  return {
    ok: true,
    changes: {
      resolutionProofStatus: next,
      proofLevel: proofLevel[next],
      proofConfirmedBy: null,
      proofConfirmedAt: null,
      ...(next === 'failed' ? { status: 'Failed attempt', tone: 'copper' as const } : {}),
      ...(next === 'unverified' ? { status: 'Unverified outcome', tone: 'brass' as const } : {}),
      ...(next === 'attempted' ? { status: 'In progress', tone: 'brass' as const } : {}),
    },
  }
}


/** Record the proof-ladder consequence of a troubleshooting attempt without ever verifying it. */
export function applyAttemptOutcomeToProof(
  record: RecordRow,
  outcome: 'attempted' | 'failed' | 'unverified',
): { ok: true; changes: Partial<RecordRow> } | { ok: false; reason: string } {
  const current = getResolutionProofStatus(record)
  if (current === 'verified') return { ok: false, reason: 'A verified case must be explicitly reopened before a new attempt can be recorded.' }
  const proofLevel: Record<ResolutionProofStatus, 0 | 1 | 2 | 3 | 4> = {
    suggested: 0, attempted: 1, failed: 2, unverified: 3, verified: 4,
  }
  if (current === outcome) {
    return { ok: true, changes: { resolutionProofStatus: outcome, proofLevel: proofLevel[outcome] } }
  }
  let state = current
  if (state !== 'attempted') {
    const toAttempted = transitionResolutionProof(state, 'attempted')
    if (!toAttempted.ok) return toAttempted
    state = 'attempted'
  }
  if (outcome !== 'attempted') {
    const toOutcome = transitionResolutionProof(state, outcome)
    if (!toOutcome.ok) return toOutcome
  }
  return {
    ok: true,
    changes: {
      resolutionProofStatus: outcome,
      proofLevel: proofLevel[outcome],
      proofConfirmedBy: null,
      proofConfirmedAt: null,
      status: outcome === 'failed' ? 'Failed attempt' : outcome === 'unverified' ? 'Unverified outcome' : 'In progress',
      tone: outcome === 'failed' ? 'copper' : outcome === 'unverified' ? 'brass' : 'brass',
    },
  }
}
