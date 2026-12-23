import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { formatCommitmentDue, getCommitmentTiming } from '@/lib/commitment-logic'
import { getResolutionProofStatus, isActiveConflictRecord, isNeedsReviewRecord, isResolvedStatus } from '@/lib/metrics'

export type ContinuitySourceKind = 'customer' | 'case' | 'commitment' | 'evidence' | 'attempt'
export type ContinuityFact = {
  id: string
  kind: ContinuitySourceKind
  label: string
  statement: string
  sourceRef: string
  sourceLabel: string
  certainty: 'recorded' | 'verified' | 'unknown'
}
export type ContinuityRisk = {
  id: string
  severity: 'high' | 'medium' | 'low'
  rule: string
  reason: string
  sourceRefs: string[]
  suggestedAction: string
}
export type CustomerContinuityBrief = {
  customer: CustomerRecord | null
  currentIssues: ContinuityFact[]
  historicalContext: ContinuityFact[]
  previousAttempts: { available: boolean; explanation: string; items: Array<{ id: string; caseId: string; action: string; outcome: 'attempted' | 'failed' | 'unverified'; actor: string; at: string; detail: string; evidenceRefs: string[] }> }
  outstandingCommitments: Array<ContinuityFact & { timing: ReturnType<typeof getCommitmentTiming> }>
  verifiedOutcomes: ContinuityFact[]
  contradictions: ContinuityFact[]
  missingInformation: string[]
  risks: ContinuityRisk[]
  recommendedNextAction: string
  sourceCount: number
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function caseSource(record: RecordRow): ContinuityFact {
  return {
    id: `case:${record.id}`,
    kind: 'case',
    label: `${record.id} · ${record.title}`,
    statement: `${record.detail} Current recorded status: ${record.status}.`,
    sourceRef: record.id,
    sourceLabel: `Case ${record.id}`,
    certainty: 'recorded',
  }
}

function commitmentSource(item: CommitmentRecord): ContinuityFact {
  return {
    id: `commitment:${normalize(item.customer)}:${normalize(item.promise)}`,
    kind: 'commitment',
    label: item.promise,
    statement: `${item.owner} is recorded as owner. Due: ${formatCommitmentDue(item)}. Stored status: ${item.status}.`,
    sourceRef: item.promise,
    sourceLabel: `Promise ledger · ${item.customer}`,
    certainty: 'recorded',
  }
}

/**
 * Build a conservative continuity brief from the current local workspace records.
 * Every operational statement has a source reference. Missing entities remain
 * explicit; this helper does not infer conversation or troubleshooting history.
 */
export function buildCustomerContinuityBrief(input: {
  customerName: string
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
  now?: number | Date
}): CustomerContinuityBrief {
  const customerKey = normalize(input.customerName)
  const customer = input.customers.find((item) => normalize(item.name) === customerKey) ?? null
  const customerCases = input.records.filter((item) => normalize(item.customer) === customerKey)
  const customerCommitments = input.commitments.filter((item) => normalize(item.customer) === customerKey)
  const activeCases = customerCases.filter((item) => !isResolvedStatus(item.status))
  const verifiedOutcomes = customerCases
    .filter((item) => getResolutionProofStatus(item) === 'verified' && (item.sources?.length ?? 0) > 0)
    .map((item) => ({
      ...caseSource(item),
      id: `verified:${item.id}`,
      label: `${item.id} · ${item.title}`,
      statement: `The case is marked verified and has ${item.sources?.length ?? 0} supporting evidence reference(s): ${(item.sources ?? []).join('; ')}.`,
      sourceLabel: `Case ${item.id} + evidence references`,
      certainty: 'verified' as const,
    }))
  const contradictions = customerCases
    .filter(isActiveConflictRecord)
    .map((item) => ({
      ...caseSource(item),
      id: `conflict:${item.id}`,
      label: `${item.id} · ${item.title}`,
      statement: `${item.detail} The record is flagged for conflict review; this brief does not decide which statement is correct.`,
    }))
  const currentIssues = activeCases.map(caseSource)
  const historicalContext = customerCases
    .filter((item) => isResolvedStatus(item.status) || getResolutionProofStatus(item) === 'failed' || getResolutionProofStatus(item) === 'unverified')
    .map(caseSource)
  const outstandingCommitments = customerCommitments
    .filter((item) => !['completed', 'cancelled', 'awaiting-approval'].includes(getCommitmentTiming(item, input.now)))
    .map((item) => ({ ...commitmentSource(item), timing: getCommitmentTiming(item, input.now) }))
  const previousAttempts = customerCases.flatMap((record) => (record.attempts ?? []).map((attempt) => ({
    id: attempt.id,
    caseId: record.id,
    action: attempt.action,
    outcome: attempt.outcome,
    actor: attempt.actor,
    at: attempt.at,
    detail: attempt.detail,
    evidenceRefs: (attempt.evidenceRefs ?? []).filter((ref) => ref.trim().length > 0),
  }))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  const risks: ContinuityRisk[] = []
  for (const item of outstandingCommitments) {
    if (item.timing === 'overdue') risks.push({
      id: `overdue:${item.id}`,
      severity: 'high',
      rule: 'Commitment deadline passed',
      reason: `${item.label} is still open and its recorded deadline has passed.`,
      sourceRefs: [item.id],
      suggestedAction: 'Confirm the current owner and obtain an approved, evidence-backed customer update before making a new promise.',
    })
    else if (item.timing === 'unscheduled') risks.push({
      id: `unscheduled:${item.id}`,
      severity: 'medium',
      rule: 'Commitment has no usable deadline',
      reason: `${item.label} has no valid, usable due instant.`,
      sourceRefs: [item.id],
      suggestedAction: 'Ask an authorised owner to set a real deadline; do not infer one from free text.',
    })
  }
  for (const item of customerCases.filter(isNeedsReviewRecord)) risks.push({
    id: `review:${item.id}`,
    severity: isActiveConflictRecord(item) ? 'high' : 'medium',
    rule: isActiveConflictRecord(item) ? 'Conflicting case information' : 'Case requires evidence review',
    reason: `${item.id} is recorded as “${item.status}”.`,
    sourceRefs: [`case:${item.id}`],
    suggestedAction: isActiveConflictRecord(item) ? 'Preserve both statements and route the conflict to an authorised reviewer.' : 'Inspect the source material and keep the outcome unverified until a reviewer confirms it.',
  })
  for (const item of activeCases.filter((record) => !record.owner.trim() || record.owner.trim().toLowerCase() === 'unassigned')) risks.push({
    id: `owner:${item.id}`,
    severity: 'medium',
    rule: 'Open case has no accountable owner',
    reason: `${item.id} is open but has no assigned owner.`,
    sourceRefs: [`case:${item.id}`],
    suggestedAction: 'Assign an accountable case owner.',
  })

  for (const record of customerCases) {
    const failedAttempts = (record.attempts ?? []).filter((attempt) => attempt.outcome === 'failed')
    if (failedAttempts.length >= 2 && !isResolvedStatus(record.status)) risks.push({
      id: `repeat-failure:${record.id}`,
      severity: 'high',
      rule: 'Repeated troubleshooting attempts failed',
      reason: `${record.id} has ${failedAttempts.length} recorded failed attempts; repeating the same approach without new evidence may not help.`,
      sourceRefs: failedAttempts.map((attempt) => `attempt:${attempt.id}`),
      suggestedAction: 'Escalate to an accountable specialist and document a materially different next step before updating the customer.',
    })
  }

  // Keep actionable high-severity risks visible in the three-item customer brief.
  // Stable sorting preserves the original order within each severity level.
  const severityOrder: Record<ContinuityRisk['severity'], number> = { high: 0, medium: 1, low: 2 }
  risks.sort((left, right) => severityOrder[left.severity] - severityOrder[right.severity])

  const missingInformation: string[] = []
  if (!customer) missingInformation.push('No matching customer profile exists in the current workspace.')
  if (customerCases.length === 0) missingInformation.push('No case records are linked to this customer.')
  if (customerCommitments.length === 0) missingInformation.push('No commitments are recorded for this customer.')
  if (customerCases.every((item) => (item.sources?.length ?? 0) === 0)) missingInformation.push('No evidence references are attached to this customer’s case records.')
  if (!verifiedOutcomes.length) missingInformation.push('No case currently meets the local verified-status plus evidence-reference rule.')
  if (previousAttempts.length === 0) missingInformation.push('No structured troubleshooting attempts are recorded for this customer in the local workspace.')
  missingInformation.push('Carrier or fulfilment events are not available in the local workspace; delivery status cannot be verified here.')

  const recommendedNextAction = risks.some((risk) => risk.severity === 'high')
    ? risks.find((risk) => risk.severity === 'high')?.suggestedAction ?? 'Review the highest-priority source record.'
    : outstandingCommitments.length
      ? 'Review the next open commitment with its named owner and confirm the latest source evidence.'
      : currentIssues.length
        ? 'Review the active case and identify any missing source evidence before responding.'
        : 'No active case or commitment is recorded; confirm whether the customer needs further assistance.'

  return {
    customer,
    currentIssues,
    historicalContext,
    previousAttempts: {
      available: previousAttempts.length > 0,
      explanation: previousAttempts.length > 0
        ? `${previousAttempts.length} structured troubleshooting attempt(s) are available from the linked case records. These are browser-local demonstration records, not provider memory.`
        : 'No individual troubleshooting-attempt records are attached to this customer in the current local workspace. No attempt history is inferred.',
      items: previousAttempts,
    },
    outstandingCommitments,
    verifiedOutcomes,
    contradictions,
    missingInformation,
    risks,
    recommendedNextAction,
    // Count distinct source references, not repeated appearances across brief sections.
    sourceCount: new Set([
      ...currentIssues.map((item) => item.sourceRef),
      ...historicalContext.map((item) => item.sourceRef),
      ...outstandingCommitments.map((item) => item.id),
      ...previousAttempts.map((item) => item.id),
      ...verifiedOutcomes.map((item) => item.sourceRef),
      ...contradictions.map((item) => item.sourceRef),
    ]).size,
  }
}
