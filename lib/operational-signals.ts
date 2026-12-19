import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { getCommitmentDueTimestamp, getCommitmentTiming } from '@/lib/commitment-logic'
import { getCustomerCaseCounts, getRecordProofLevel, isActiveConflictRecord, isNeedsReviewRecord, isResolvedStatus } from '@/lib/metrics'

export type SignalPriority = 'critical' | 'high' | 'medium' | 'low'
export type SignalCategory = 'commitment' | 'case' | 'customer'
export type SignalKind =
  | 'commitment-overdue'
  | 'commitment-awaiting-approval'
  | 'commitment-due-soon'
  | 'commitment-unscheduled'
  | 'contradiction-review'
  | 'evidence-review'
  | 'stale-case'
  | 'customer-health'

export type OperationalSignal = {
  id: string
  kind: SignalKind
  category: SignalCategory
  priority: SignalPriority
  score: number
  title: string
  customer: string
  owner: string
  summary: string
  recommendedAction: string
  destination: 'Promise ledger' | 'Support inbox' | 'Contradiction watch' | 'Resolution intelligence' | 'Customers'
  entityId: string
  detectedAt: string
  dueAt: number | null
  rationale: string[]
  playbook: string[]
}

export type OperationalSignalInput = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
  now?: number | Date
  staleAfterMs?: number
}

export type OperationalSignalPortfolio = {
  items: OperationalSignal[]
  total: number
  critical: number
  high: number
  medium: number
  low: number
  byCategory: Record<SignalCategory, number>
  generatedAt: string
}

const priorityOrder: Record<SignalPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 }
const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_STALE_AFTER_MS = 72 * 60 * 60 * 1000

function isoAt(now: number): string {
  return new Date(now).toISOString()
}

function overdueHours(dueAt: number | null, now: number): number | null {
  if (dueAt === null || dueAt >= now) return null
  return Math.floor((now - dueAt) / (60 * 60 * 1000))
}

function priorityForScore(score: number): SignalPriority {
  if (score >= 90) return 'critical'
  if (score >= 78) return 'high'
  if (score >= 55) return 'medium'
  return 'low'
}

function signal(input: Omit<OperationalSignal, 'priority'>): OperationalSignal {
  return { ...input, priority: priorityForScore(input.score) }
}

function normalizeOwner(value: string): string {
  return value.trim() || 'Unassigned'
}

function safeDueLabel(timestamp: number | null): string {
  if (timestamp === null) return 'Deadline unavailable'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
}

/**
 * Produce a deterministic, explainable operational queue from the shared records.
 * This is a rules engine for the local demo, not an AI model or an SLA contract.
 */
export function deriveOperationalSignals(input: OperationalSignalInput): OperationalSignalPortfolio {
  const now = input.now instanceof Date ? input.now.getTime() : input.now ?? Date.now()
  const staleAfterMs = Number.isFinite(input.staleAfterMs) && (input.staleAfterMs ?? 0) > 0
    ? input.staleAfterMs as number
    : DEFAULT_STALE_AFTER_MS
  const generatedAt = isoAt(now)
  const items: OperationalSignal[] = []

  for (const item of input.commitments) {
    const timing = getCommitmentTiming(item, now)
    const dueAt = getCommitmentDueTimestamp(item)
    const base = {
      customer: item.customer,
      owner: normalizeOwner(item.owner),
      entityId: `${item.customer}::${item.promise}`,
      detectedAt: generatedAt,
      dueAt,
    }

    if (timing === 'awaiting-approval') {
      items.push(signal({
        ...base,
        id: `commitment-awaiting-approval:${base.entityId}`,
        kind: 'commitment-awaiting-approval',
        category: 'commitment',
        score: 58,
        title: 'Candidate promise needs human approval',
        summary: `${item.promise} · the suggested commitment is not active until an authorised reviewer approves it.`,
        recommendedAction: 'Review the customer statement, owner and deadline; approve or reject the candidate explicitly.',
        destination: 'Promise ledger',
        rationale: ['The promise is marked as awaiting human approval.', 'The execution deadline and SLA clock do not start before approval.'],
        playbook: ['Open the candidate promise and inspect its source conversation.', 'Confirm that the owner and due date are accurate.', 'Record an attributable approval or a reasoned rejection.'],
      }))
      continue
    }

    if (timing === 'overdue') {
      const hours = overdueHours(dueAt, now)
      const score = hours === null ? 84 : hours >= 72 ? 98 : hours >= 24 ? 91 : 82
      items.push(signal({
        ...base,
        id: `commitment-overdue:${base.entityId}`,
        kind: 'commitment-overdue',
        category: 'commitment',
        score,
        title: 'Commitment is overdue',
        summary: `${item.promise} · ${hours === null ? 'The stored status is overdue, but the exact due time is unavailable.' : `${hours} hour(s) past ${safeDueLabel(dueAt)}.`}`,
        recommendedAction: 'Confirm ownership and record the next customer-facing update.',
        destination: 'Promise ledger',
        rationale: [hours === null ? 'The record is explicitly marked overdue.' : `Deadline passed ${hours} hour(s) ago.`, 'An overdue promise can affect customer trust and downstream case closure.'],
        playbook: ['Confirm the current owner and latest source conversation.', 'Agree a realistic next update with the customer.', 'Record the revised deadline and preserve the original history.'],
      }))
      continue
    }

    if (timing === 'due-soon') {
      items.push(signal({
        ...base,
        id: `commitment-due:${base.entityId}`,
        kind: 'commitment-due-soon',
        category: 'commitment',
        score: 68,
        title: 'Commitment approaching deadline',
        summary: `${item.promise} · due ${safeDueLabel(dueAt)}.`,
        recommendedAction: 'Check progress and confirm that the owner can meet the deadline.',
        destination: 'Promise ledger',
        rationale: ['The deadline falls within the next 24 hours.', 'A proactive check can prevent an avoidable overdue commitment.'],
        playbook: ['Review the latest case update.', 'Confirm any dependency or blocker.', 'Send a progress update before the deadline if appropriate.'],
      }))
      continue
    }

    if (timing === 'unscheduled') {
      items.push(signal({
        ...base,
        id: `commitment-unscheduled:${base.entityId}`,
        kind: 'commitment-unscheduled',
        category: 'commitment',
        score: 38,
        title: 'Commitment has no usable deadline',
        summary: `${item.promise} · ${item.due?.trim() || 'No deadline recorded'}.`,
        recommendedAction: 'Agree and record a due date or document why the commitment is date-free.',
        destination: 'Promise ledger',
        rationale: ['An active commitment has no parseable deadline.', 'Without a due date, deadline monitoring cannot assess timeliness.'],
        playbook: ['Open the source conversation.', 'Confirm whether a date was promised.', 'Add the agreed deadline or document the exception.'],
      }))
    }
  }

  for (const record of input.records) {
    if (isResolvedStatus(record.status)) continue
    const proofLevel = getRecordProofLevel(record)
    const sources = record.sources?.filter(Boolean) ?? []
    const recordBase = {
      customer: record.customer,
      owner: normalizeOwner(record.owner),
      entityId: record.id,
      detectedAt: generatedAt,
      dueAt: null,
    }

    if (isActiveConflictRecord(record)) {
      items.push(signal({
        ...recordBase,
        id: `case-conflict:${record.id}`,
        kind: 'contradiction-review',
        category: 'case',
        score: 93,
        title: 'Conflicting information needs review',
        summary: `${record.title} · ${sources.length ? sources.join(' / ') : 'No source references attached'}.`,
        recommendedAction: 'Compare original timestamps and sources before accepting either statement.',
        destination: 'Contradiction watch',
        rationale: ['The case is marked as a conflict or dispute.', 'A later statement may be an update; chronology must be checked before concluding it is a contradiction.'],
        playbook: ['Open each original source and note its timestamp.', 'Determine whether the statements conflict or represent a legitimate update.', 'Record the reviewer decision without rewriting the original source.'],
      }))
      continue
    }

    if (isNeedsReviewRecord(record)) {
      const score = proofLevel <= 1 ? 82 : 72
      items.push(signal({
        ...recordBase,
        id: `case-evidence:${record.id}`,
        kind: 'evidence-review',
        category: 'case',
        score,
        title: 'Resolution evidence needs review',
        summary: `${record.title} · proof level ${proofLevel} · ${sources.length} source reference(s).`,
        recommendedAction: 'Review the source and update the proof level only when its criteria are met.',
        destination: 'Resolution intelligence',
        rationale: [proofLevel <= 1 ? 'The record has a claim or no documented evidence level beyond the initial stages.' : `The record is at proof level ${proofLevel}; higher levels require additional verification.`, 'AI or employee claims are not independent confirmation by themselves.'],
        playbook: ['Inspect the original source material.', 'Document whether the evidence supports the claimed outcome.', 'Keep level 4 reserved for independently confirmed outcomes.'],
      }))
    } else if (sources.length === 0 && /resolved|completed|closed/i.test(record.status) && proofLevel < 4) {
      items.push(signal({
        ...recordBase,
        id: `case-source-gap:${record.id}`,
        kind: 'evidence-review',
        category: 'case',
        score: 56,
        title: 'Closed case has no source reference',
        summary: `${record.title} · operationally closed, but no source reference is attached.`,
        recommendedAction: 'Attach the source supporting the closure or leave the outcome unverified.',
        destination: 'Resolution intelligence',
        rationale: ['The case is operationally closed.', 'No source reference is attached and the record is not independently confirmed.'],
        playbook: ['Locate the source conversation or completion event.', 'Attach its reference to the case.', 'Do not promote the proof level without evidence.'],
      }))
    }

    if (record.updatedAt) {
      const updatedAt = Date.parse(record.updatedAt)
      const ageMs = now - updatedAt
      if (Number.isFinite(updatedAt) && ageMs >= staleAfterMs) {
        const ageDays = Math.floor(ageMs / DAY_MS)
        items.push(signal({
          ...recordBase,
          id: `case-stale:${record.id}`,
          kind: 'stale-case',
          category: 'case',
          score: ageDays >= 14 ? 74 : 58,
          title: 'Case has not been updated recently',
          summary: `${record.title} · last saved update was ${ageDays} day(s) ago.`,
          recommendedAction: 'Check for a missing customer update, dependency or owner handoff.',
          destination: 'Support inbox',
          rationale: [`The open case has no saved update within ${Math.floor(staleAfterMs / DAY_MS)} day(s).`, 'Stale status is a follow-up cue, not proof that work has stopped.'],
          playbook: ['Check the latest conversation and internal notes.', 'Confirm the next responsible owner.', 'Record a concise update or next checkpoint.'],
        }))
      }
    }
  }

  for (const customer of input.customers) {
    const caseCounts = getCustomerCaseCounts(customer.name, input.records)
    const health = customer.health.trim().toLocaleLowerCase()
    if (caseCounts.open === 0 || !/attention|at risk|review|critical/.test(health)) continue
    const relatedOverdue = input.commitments.filter((item) => item.customer === customer.name && getCommitmentTiming(item, now) === 'overdue').length
    const score = health.includes('critical') || relatedOverdue >= 2 ? 88 : health.includes('attention') || relatedOverdue > 0 ? 76 : 64
    items.push(signal({
      id: `customer-health:${customer.name}`,
      kind: 'customer-health',
      category: 'customer',
      score,
      title: 'Customer relationship needs attention',
      customer: customer.name,
      owner: normalizeOwner(customer.owner),
      entityId: customer.name,
      detectedAt: generatedAt,
      dueAt: null,
      summary: `${customer.health} · ${caseCounts.open} open case(s) · ${relatedOverdue} overdue commitment(s).`,
      recommendedAction: 'Review the account context and align on the next customer update.',
      destination: 'Customers',
      rationale: [`Customer health is currently labelled “${customer.health}”.`, `${caseCounts.open} linked case(s) remain open.`, ...(relatedOverdue ? [`${relatedOverdue} linked commitment(s) are overdue.`] : [])],
      playbook: ['Review the recent conversation and unresolved cases.', 'Check for overdue promises or conflicting information.', 'Agree on one clear account update and owner.'],
    }))
  }

  const unique = new Map<string, OperationalSignal>()
  for (const item of items) {
    const existing = unique.get(item.id)
    if (!existing || existing.score < item.score) unique.set(item.id, item)
  }
  const sorted = [...unique.values()].sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]
    || b.score - a.score
    || (a.dueAt ?? Number.POSITIVE_INFINITY) - (b.dueAt ?? Number.POSITIVE_INFINITY)
    || a.title.localeCompare(b.title))
  const count = (priority: SignalPriority) => sorted.filter((item) => item.priority === priority).length

  return {
    items: sorted,
    total: sorted.length,
    critical: count('critical'),
    high: count('high'),
    medium: count('medium'),
    low: count('low'),
    byCategory: {
      commitment: sorted.filter((item) => item.category === 'commitment').length,
      case: sorted.filter((item) => item.category === 'case').length,
      customer: sorted.filter((item) => item.category === 'customer').length,
    },
    generatedAt,
  }
}

export function getOperationalSignalPriorityLabel(priority: SignalPriority): string {
  const labels: Record<SignalPriority, string> = {
    critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low',
  }
  return labels[priority]
}
