import type { CommitmentRecord } from '@/lib/demo-data'
import { isValidIsoInstant } from '@/lib/iso-time'
import { getCommitmentApprovalState } from '@/lib/commitment-approval'

export type CommitmentTiming = 'awaiting-approval' | 'overdue' | 'due-soon' | 'on-track' | 'completed' | 'cancelled' | 'unscheduled'

const DAY_MS = 24 * 60 * 60 * 1000

export type CommitmentDeadlineState =
  | { kind: 'valid'; timestamp: number }
  | { kind: 'missing' }
  | { kind: 'invalid' }

/** Classify a deadline without silently falling back from a malformed saved ISO value. */
export function getCommitmentDeadlineState(
  item: Pick<CommitmentRecord, 'due' | 'dueAt'>,
): CommitmentDeadlineState {
  if (typeof item.dueAt === 'string' && item.dueAt.trim()) {
    const value = item.dueAt.trim()
    const timestamp = Date.parse(value)
    // Persisted dueAt values must be real, explicit-timezone ISO instants.
    if (!isValidIsoInstant(value) || !Number.isFinite(timestamp)) {
      return { kind: 'invalid' }
    }
    return { kind: 'valid', timestamp }
  }

  const due = typeof item.due === 'string' ? item.due.trim() : ''
  if (!due || /^(tbd|to be determined|awaiting date|unscheduled|no deadline|not set|pending)$/i.test(due)) {
    return { kind: 'missing' }
  }

  const timestamp = getCommitmentDueTimestamp({ due })
  return timestamp === null ? { kind: 'invalid' } : { kind: 'valid', timestamp }
}

/** Return a valid deadline timestamp, or null for legacy/free-text records. */
export function getCommitmentDueTimestamp(item: Pick<CommitmentRecord, 'due' | 'dueAt'>): number | null {
  if (typeof item.dueAt === 'string' && item.dueAt.trim()) {
    if (!isValidIsoInstant(item.dueAt)) return null
    const timestamp = Date.parse(item.dueAt)
    return Number.isFinite(timestamp) ? timestamp : null
  }

  // A date-only string can be parsed safely as a local date at end-of-day.
  const dateOnlyMatch = item.due.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1] ?? NaN)
    const month = Number(dateOnlyMatch[2] ?? NaN)
    const day = Number(dateOnlyMatch[3] ?? NaN)
    if (Number.isInteger(year) && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const date = new Date(year, month - 1, day, 23, 59, 59, 999)
      if (!Number.isNaN(date.getTime()) && date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) return date.getTime()
    }
  }

  // Backward compatibility for the original demo snapshot's month/day labels.
  // New records always store an ISO dueAt value; this branch only migrates old local data.
  if (/^[A-Za-z]{3} \d{1,2}, \d{1,2}:\d{2} (AM|PM)$/i.test(item.due)) {
    const legacyDate = new Date(`${item.due}, 2026`)
    if (!Number.isNaN(legacyDate.getTime())) return legacyDate.getTime()
  }

  return null
}

/**
 * Derive urgency from the actual due instant while respecting terminal statuses.
 * The injectable clock keeps this business logic deterministic in tests.
 */
export function getCommitmentTiming(
  item: CommitmentRecord,
  now: number | Date = Date.now(),
): CommitmentTiming {
  const approvalState = getCommitmentApprovalState(item)
  if (approvalState === 'pending') return 'awaiting-approval'
  if (approvalState === 'rejected') return 'cancelled'
  const status = item.status.trim().toLowerCase()
  if (/^(completed|resolved)\b/.test(status)) return 'completed'
  if (/^(cancelled|canceled)\b/.test(status)) return 'cancelled'

  const nowMs = now instanceof Date ? now.getTime() : now
  if (!Number.isFinite(nowMs)) return 'unscheduled'
  const deadline = getCommitmentDeadlineState(item)
  if (deadline.kind === 'invalid') return 'unscheduled'
  if (deadline.kind === 'missing') {
    if (status === 'overdue') return 'overdue'
    if (status === 'due today' || status === 'due soon') return 'due-soon'
    return 'unscheduled'
  }
  const dueTimestamp = deadline.timestamp
  if (dueTimestamp < nowMs) return 'overdue'
  if (dueTimestamp <= nowMs + DAY_MS) return 'due-soon'
  return 'on-track'
}

/** Status text for display; a stored status never hides a missed deadline. */
export function getCommitmentDisplayStatus(item: CommitmentRecord, now: number | Date = Date.now()): string {
  const approvalState = getCommitmentApprovalState(item)
  if (approvalState === 'pending') return 'Awaiting approval'
  if (approvalState === 'rejected') return 'Rejected'
  const timing = getCommitmentTiming(item, now)
  if (timing === 'overdue') return 'Overdue'
  if (timing === 'due-soon') return 'Due soon'
  if (timing === 'completed') return 'Completed'
  if (timing === 'cancelled') return 'Cancelled'
  if (item.status.trim().toLowerCase() === 'due today') return 'Due soon'
  return item.status
}

export function getCommitmentTone(item: CommitmentRecord, now: number | Date = Date.now()): 'sage' | 'brass' | 'copper' | 'neutral' {
  const approvalState = getCommitmentApprovalState(item)
  if (approvalState === 'pending') return 'brass'
  if (approvalState === 'rejected') return 'neutral'
  const timing = getCommitmentTiming(item, now)
  if (timing === 'overdue') return 'copper'
  if (timing === 'due-soon') return 'brass'
  if (timing === 'completed' || item.status.trim().toLowerCase() === 'in progress') return 'sage'
  if (timing === 'cancelled') return 'neutral'
  return item.tone
}

export function formatCommitmentDue(item: Pick<CommitmentRecord, 'due' | 'dueAt'>): string {
  const timestamp = getCommitmentDueTimestamp(item)
  if (timestamp === null) return item.due
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(timestamp)
}

/** Convert an ISO deadline to the value expected by a datetime-local input. */
export function toDateTimeLocalValue(isoValue?: string): string {
  if (!isoValue || !isValidIsoInstant(isoValue)) return ''
  const date = new Date(isoValue)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

/** Convert a datetime-local value to an ISO instant without assuming a timezone. */
export function fromDateTimeLocalValue(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3])
  const hour = Number(match[4]); const minute = Number(match[5])
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null
  const date = new Date(year, month - 1, day, hour, minute)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) return null
  return date.toISOString()
}

/** Map historic urgency labels and current states to the editable workflow values. */
export function getCommitmentEditableStatus(item: Pick<CommitmentRecord, 'status'>): 'Open' | 'In Progress' | 'Awaiting review' | 'Completed' | 'Cancelled' {
  const status = item.status.trim().toLowerCase()
  if (/^(completed|resolved)\b/.test(status)) return 'Completed'
  if (/^(cancelled|canceled)\b/.test(status)) return 'Cancelled'
  if (status === 'in progress') return 'In Progress'
  if (status === 'awaiting review') return 'Awaiting review'
  return 'Open'
}

/** True only for a valid ISO instant strictly later than the supplied clock. */
export function isFutureDeadline(value: string, now: number | Date = Date.now()): boolean {
  if (!isValidIsoInstant(value)) return false
  const timestamp = Date.parse(value)
  const nowMs = now instanceof Date ? now.getTime() : now
  return Number.isFinite(timestamp) && Number.isFinite(nowMs) && timestamp > nowMs
}

/**
 * Allow an existing overdue deadline to remain unchanged while editing owner/status,
 * but require any genuinely changed deadline to be a valid future instant.
 * Minute precision matches the native datetime-local control.
 */
export function isAllowedCommitmentDeadlineEdit(
  current: Pick<CommitmentRecord, 'due' | 'dueAt'>,
  nextIsoValue: string,
  now: number | Date = Date.now(),
): boolean {
  if (!isValidIsoInstant(nextIsoValue)) return false
  const nextTimestamp = Date.parse(nextIsoValue)
  if (!Number.isFinite(nextTimestamp)) return false
  const currentTimestamp = getCommitmentDueTimestamp(current)
  if (currentTimestamp !== null && Math.floor(currentTimestamp / 60_000) === Math.floor(nextTimestamp / 60_000)) return true
  return isFutureDeadline(nextIsoValue, now)
}
