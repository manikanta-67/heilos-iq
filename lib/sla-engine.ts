import type { CommitmentRecord } from '@/lib/demo-data'
import { getCommitmentDueTimestamp, getCommitmentTiming } from '@/lib/commitment-logic'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Transparent demonstration policy. These thresholds are illustrative and must
 * be replaced by an organization's approved contractual/service policy before
 * this module is used for production escalation decisions.
 */
export type SlaPolicy = { watchWindowMs: number; escalationAfterMs: number; criticalAfterMs: number }

export const DEFAULT_SLA_POLICY: Readonly<SlaPolicy> = Object.freeze({
  watchWindowMs: 24 * HOUR_MS,
  escalationAfterMs: 24 * HOUR_MS,
  criticalAfterMs: 72 * HOUR_MS,
})

export type SlaLevel = 'pending-approval' | 'healthy' | 'watch' | 'breached' | 'escalated' | 'critical' | 'closed' | 'untracked'
export type SlaFilter = 'all' | 'attention' | 'overdue' | 'untracked' | 'approval'

export type SlaAssessment = {
  id: string
  commitment: string
  customer: string
  owner: string
  dueAt: number | null
  remainingMs: number | null
  overdueMs: number
  level: SlaLevel
  escalation: 'none' | 'owner' | 'team-lead' | 'manager'
  label: string
  action: string
}

export type SlaPortfolio = {
  items: SlaAssessment[]
  active: number
  healthy: number
  watch: number
  breached: number
  escalated: number
  critical: number
  untracked: number
  pendingApproval: number
  closed: number
  nextDue: SlaAssessment | null
}

function labelFor(level: SlaLevel, remainingMs: number | null, overdueMs: number): string {
  if (level === 'pending-approval') return 'Awaiting human approval'
  if (level === 'closed') return 'Closed'
  if (level === 'untracked') return 'No deadline'
  if (level === 'healthy' && remainingMs !== null) return `Due in ${formatDuration(remainingMs)}`
  if (level === 'watch' && remainingMs !== null) return `Due in ${formatDuration(remainingMs)}`
  if (level === 'breached') return `Overdue ${formatDuration(overdueMs)}`
  if (level === 'escalated') return `Escalated · ${formatDuration(overdueMs)} late`
  return `Critical · ${formatDuration(overdueMs)} late`
}

export function formatDuration(milliseconds: number): string {
  if (!Number.isFinite(milliseconds)) return 'time unavailable'
  const minutes = Math.max(0, Math.floor(Math.abs(milliseconds) / 60_000))
  const days = Math.floor(minutes / (24 * 60))
  const hours = Math.floor((minutes % (24 * 60)) / 60)
  const remainder = minutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${remainder}m`
  return `${remainder}m`
}

export function assessCommitmentSla(
  item: CommitmentRecord,
  now: number | Date = Date.now(),
  policy: SlaPolicy = DEFAULT_SLA_POLICY,
): SlaAssessment {
  const nowMs = now instanceof Date ? now.getTime() : now
  const dueAt = getCommitmentDueTimestamp(item)
  const id = `${item.customer.trim().toLocaleLowerCase()}::${item.promise.trim().toLocaleLowerCase()}`

  // A real deadline must never be evaluated against an unavailable clock.
  if (!Number.isFinite(nowMs)) {
    const approvalState = getCommitmentTiming(item, nowMs)
    if (approvalState === 'completed' || approvalState === 'cancelled') {
      return {
        id, commitment: item.promise, customer: item.customer, owner: item.owner,
        dueAt, remainingMs: null, overdueMs: 0, level: 'closed',
        escalation: 'none', label: 'Closed', action: 'No action required',
      }
    }
    if (approvalState === 'awaiting-approval') {
      return {
        id, commitment: item.promise, customer: item.customer, owner: item.owner,
        dueAt, remainingMs: null, overdueMs: 0, level: 'pending-approval',
        escalation: 'none', label: 'Awaiting human approval',
        action: 'Human approval is required before the commitment becomes active or its SLA clock starts.',
      }
    }
    return {
      id, commitment: item.promise, customer: item.customer, owner: item.owner,
      dueAt, remainingMs: null, overdueMs: 0, level: 'untracked',
      escalation: 'none', label: dueAt === null ? 'No deadline' : 'Time unavailable',
      action: 'Refresh the local clock before evaluating this deadline',
    }
  }

  const timing = getCommitmentTiming(item, nowMs)
  const remainingMs = dueAt === null ? null : dueAt - nowMs
  const overdueMs = remainingMs !== null && remainingMs < 0 ? Math.abs(remainingMs) : 0

  let level: SlaLevel
  let escalation: SlaAssessment['escalation'] = 'none'
  let action = 'No action required'

  if (timing === 'completed' || timing === 'cancelled') {
    level = 'closed'
  } else if (timing === 'awaiting-approval') {
    level = 'pending-approval'
    action = 'Human approval is required before the commitment becomes active or its SLA clock starts.'
  } else if (!Number.isFinite(nowMs)) {
    level = 'untracked'
    action = 'Refresh the local clock before evaluating this deadline'
  } else if (dueAt === null && timing === 'overdue') {
    level = 'breached'
    escalation = 'owner'
    action = 'Owner follow-up required; exact due instant is unavailable'
  } else if (dueAt === null && timing === 'due-soon') {
    level = 'watch'
    action = 'Confirm the due time with the owner'
  } else if (dueAt === null) {
    level = 'untracked'
    action = 'Assign a valid due date'
  } else if (remainingMs !== null && remainingMs < 0) {
    if (overdueMs >= policy.criticalAfterMs) {
      level = 'critical'
      escalation = 'manager'
      action = 'Manager review recommended'
    } else if (overdueMs >= policy.escalationAfterMs) {
      level = 'escalated'
      escalation = 'team-lead'
      action = 'Team-lead review recommended'
    } else {
      level = 'breached'
      escalation = 'owner'
      action = 'Owner follow-up required'
    }
  } else if (remainingMs !== null && remainingMs <= policy.watchWindowMs) {
    level = 'watch'
    action = 'Confirm the next step with the owner'
  } else {
    level = 'healthy'
  }

  return {
    id,
    commitment: item.promise,
    customer: item.customer,
    owner: item.owner,
    dueAt,
    remainingMs,
    overdueMs,
    level,
    escalation,
    label: dueAt === null && level === 'breached' ? 'Overdue · exact time unavailable'
      : dueAt === null && level === 'watch' ? 'Due soon · exact time unavailable'
      : labelFor(level, remainingMs, overdueMs),
    action,
  }
}

const priority: Record<SlaLevel, number> = {
  critical: 0,
  escalated: 1,
  breached: 2,
  watch: 3,
  'pending-approval': 4,
  untracked: 5,
  healthy: 6,
  closed: 7,
}

export function deriveSlaPortfolio(
  commitments: CommitmentRecord[],
  now: number | Date = Date.now(),
): SlaPortfolio {
  const items = commitments
    .map((item, index) => {
      const assessment = assessCommitmentSla(item, now)
      return { ...assessment, id: `${assessment.id}::${index}` }
    })
    .sort((a, b) => priority[a.level] - priority[b.level]
      || (a.dueAt ?? Number.POSITIVE_INFINITY) - (b.dueAt ?? Number.POSITIVE_INFINITY)
      || a.commitment.localeCompare(b.commitment))

  const count = (level: SlaLevel) => items.filter((item) => item.level === level).length
  const active = items.filter((item) => item.level !== 'closed' && item.level !== 'pending-approval').length
  const nextDue = items.find((item) => item.dueAt !== null && item.level !== 'closed' && item.level !== 'pending-approval' && item.remainingMs !== null && item.remainingMs >= 0) ?? null
  return {
    items,
    active,
    healthy: count('healthy'),
    watch: count('watch'),
    breached: count('breached'),
    escalated: count('escalated'),
    critical: count('critical'),
    untracked: count('untracked'),
    pendingApproval: count('pending-approval'),
    closed: count('closed'),
    nextDue,
  }
}

export function filterSlaItems(items: SlaAssessment[], filter: SlaFilter): SlaAssessment[] {
  if (filter === 'approval') return items.filter((item) => item.level === 'pending-approval')
  if (filter === 'attention') return items.filter((item) => ['watch', 'breached', 'escalated', 'critical'].includes(item.level))
  if (filter === 'overdue') return items.filter((item) => ['breached', 'escalated', 'critical'].includes(item.level))
  if (filter === 'untracked') return items.filter((item) => item.level === 'untracked')
  return items.filter((item) => item.level !== 'closed')
}

export function getSlaSeverityLabel(level: SlaLevel): string {
  const labels: Record<SlaLevel, string> = {
    'pending-approval': 'Awaiting approval',
    healthy: 'On track',
    watch: 'Due soon',
    breached: 'Overdue',
    escalated: 'Escalated',
    critical: 'Critical',
    closed: 'Closed',
    untracked: 'Unscheduled',
  }
  return labels[level]
}

export const SLA_TIME_UNITS = { hour: HOUR_MS, day: DAY_MS }
