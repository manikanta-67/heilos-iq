import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { getCommitmentTiming } from '@/lib/commitment-logic'
import { getResolutionProofStatus, hasValidVerificationProof, isNeedsReviewRecord, isResolvedStatus } from '@/lib/metrics'

const DAY_MS = 24 * 60 * 60 * 1000
const SNAPSHOT_REFERENCE = new Date('2026-12-18T23:59:59+05:30')
const DEMO_TIME_ZONE = 'Asia/Kolkata'
const DEMO_OFFSET_MINUTES = 330

export type ActivityBucket = {
  label: string
  start: number
  active: number
  resolved: number
}

export type OwnerWorkload = {
  owner: string
  activeCases: number
  reviewCases: number
  activeCommitments: number
  overdueCommitments: number
  totalOpenItems: number
  attentionScore: number
}

export type EvidenceCoverage = {
  totalRecords: number
  withSources: number
  withoutSources: number
  independentlyConfirmed: number
  sourceCoveragePercent: number
}


function getDemoCalendarDate(referenceDate: Date): { year: number; month: number; day: number } | null {
  if (!Number.isFinite(referenceDate.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DEMO_TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(referenceDate)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const year = Number(values.year)
  const month = Number(values.month)
  const day = Number(values.day)
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

function createDemoTimestamp(
  date: { year: number; month: number; day: number },
  dayOffset: number,
  clock: { hours: number; minutes: number },
): number {
  // The original demonstration labels were authored in India Standard Time (UTC+05:30).
  return Date.UTC(date.year, date.month - 1, date.day + dayOffset, clock.hours, clock.minutes) - DEMO_OFFSET_MINUTES * 60_000
}

function parseClock(value: string): { hours: number; minutes: number } | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2])
  const meridiem = match[3]?.toUpperCase()
  if (hours < 1 || hours > 12 || minutes > 59 || (meridiem !== 'AM' && meridiem !== 'PM')) return null
  if (meridiem === 'AM') hours = hours === 12 ? 0 : hours
  else hours = hours === 12 ? 12 : hours + 12
  return { hours, minutes }
}

/**
 * Parse the demonstration date labels without silently assigning an arbitrary year.
 * Legacy labels are relative to the bundled 18 Dec 2026 snapshot; new records should
 * store updatedAt as an ISO timestamp and bypass this compatibility parser.
 */
export function parseRecordUpdatedAt(
  label: string,
  referenceDate: Date = SNAPSHOT_REFERENCE,
): number | null {
  const value = label.trim()
  if (!value) return null

  const todayOrYesterday = value.match(/^(Today|Yesterday)(?:,|\s*[·-])?\s*(\d{1,2}:\d{2}\s*(?:AM|PM))?$/i)
  if (todayOrYesterday) {
    const calendarDate = getDemoCalendarDate(referenceDate)
    if (!calendarDate) return null
    const relativeDay = todayOrYesterday[1]?.toLowerCase()
    const dayOffset = relativeDay === 'yesterday' ? -1 : 0
    const clockLabel = todayOrYesterday[2]
    const clock = clockLabel ? parseClock(clockLabel) : { hours: 12, minutes: 0 }
    if (!clock) return null
    return createDemoTimestamp(calendarDate, dayOffset, clock)
  }

  if (/^(just now|just added)$/i.test(value)) return referenceDate.getTime()

  // e.g. "Dec 17, 2:14 PM" — use the snapshot year deliberately.
  const monthDay = value.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{1,2}:\d{2}\s*(?:AM|PM))$/i)
  if (monthDay) {
    const monthLabel = monthDay[1]
    const dayLabel = monthDay[2]
    const clockLabel = monthDay[3]
    if (!monthLabel || !dayLabel || !clockLabel) return null
    const clock = parseClock(clockLabel)
    const calendarDate = getDemoCalendarDate(referenceDate)
    if (!clock || !calendarDate) return null
    const monthAnchor = new Date(`${monthLabel} 1, ${calendarDate.year} UTC`)
    if (!Number.isFinite(monthAnchor.getTime())) return null
    const month = monthAnchor.getUTCMonth() + 1
    const day = Number(dayLabel)
    const daysInMonth = new Date(Date.UTC(calendarDate.year, month, 0)).getUTCDate()
    if (!Number.isInteger(day) || day < 1 || day > daysInMonth) return null
    return createDemoTimestamp({ ...calendarDate, month, day }, 0, clock)
  }

  // Newly created rows currently use "Dec 18, 2026, 7:42 PM".
  const withYear = Date.parse(value)
  return Number.isFinite(withYear) ? withYear : null
}

export function getRecordUpdatedTimestamp(
  record: Pick<RecordRow, 'date' | 'updatedAt'>,
  referenceDate: Date = SNAPSHOT_REFERENCE,
): number | null {
  if (record.updatedAt) {
    const timestamp = Date.parse(record.updatedAt)
    if (Number.isFinite(timestamp)) return timestamp
  }
  return parseRecordUpdatedAt(record.date, referenceDate)
}

/**
 * Group case records by their saved last-updated time. The two series describe the
 * current status of records at that date; this is not a substitute for an event log.
 */
export function deriveRecordActivitySeries(
  records: RecordRow[],
  periodDays: 7 | 30 | 90 = 30,
  now: number | Date = Date.now(),
): { buckets: ActivityBucket[]; plottedRecords: number; undatedRecords: number; maxValue: number } {
  const nowMs = now instanceof Date ? now.getTime() : now
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()
  const start = safeNow - periodDays * DAY_MS
  const bucketCount = 7
  const bucketDuration = (periodDays * DAY_MS) / bucketCount
  const buckets: ActivityBucket[] = Array.from({ length: bucketCount }, (_, index) => {
    const bucketStart = start + index * bucketDuration
    return {
      label: new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(bucketStart),
      start: bucketStart,
      active: 0,
      resolved: 0,
    }
  })

  let plottedRecords = 0
  let undatedRecords = 0
  for (const record of records) {
    const timestamp = getRecordUpdatedTimestamp(record)
    if (timestamp === null) {
      undatedRecords += 1
      continue
    }
    if (timestamp < start || timestamp > safeNow) continue
    const index = Math.min(bucketCount - 1, Math.floor((timestamp - start) / bucketDuration))
    const bucket = buckets[index]
    if (!bucket) {
      undatedRecords += 1
      continue
    }
    if (isResolvedStatus(record.status)) bucket.resolved += 1
    else bucket.active += 1
    plottedRecords += 1
  }

  const maxValue = Math.max(1, ...buckets.map((bucket) => bucket.active + bucket.resolved))
  return { buckets, plottedRecords, undatedRecords, maxValue }
}

function resolveOwnerAlias(owner: string, customerName: string, customers: CustomerRecord[]): string {
  const candidate = customers.find((customer) => customer.name === customerName)?.owner?.trim()
  const alias = owner.trim().match(/^([A-Za-z])\.?\s+([A-Za-z'-]+)$/)
  if (candidate && alias) {
    const parts = candidate.split(/\s+/)
    const first = parts[0] ?? ''
    const last = parts[parts.length - 1] ?? ''
    const aliasInitial = alias[1]?.toLowerCase()
    const aliasSurname = alias[2]?.toLowerCase()
    if (aliasInitial && aliasSurname && first[0]?.toLowerCase() === aliasInitial && last.toLowerCase() === aliasSurname) {
      return candidate
    }
  }
  return owner.trim() || 'Unassigned'
}

/** Aggregate owner workload from the same case and commitment records used elsewhere. */
export function deriveOwnerWorkload(
  customers: CustomerRecord[],
  records: RecordRow[],
  commitments: CommitmentRecord[],
  now: number | Date = Date.now(),
): OwnerWorkload[] {
  const owners = new Map<string, OwnerWorkload>()
  const ensure = (ownerName: string) => {
    const key = ownerName.toLocaleLowerCase()
    let item = owners.get(key)
    if (!item) {
      item = {
        owner: ownerName,
        activeCases: 0,
        reviewCases: 0,
        activeCommitments: 0,
        overdueCommitments: 0,
        totalOpenItems: 0,
        attentionScore: 0,
      }
      owners.set(key, item)
    }
    return item
  }

  for (const record of records) {
    const workload = ensure(record.owner.trim() || 'Unassigned')
    if (!isResolvedStatus(record.status)) workload.activeCases += 1
    if (isNeedsReviewRecord(record)) workload.reviewCases += 1
  }

  for (const commitment of commitments) {
    const timing = getCommitmentTiming(commitment, now)
    if (timing === 'completed' || timing === 'cancelled' || timing === 'awaiting-approval') continue
    const ownerName = resolveOwnerAlias(commitment.owner, commitment.customer, customers)
    const workload = ensure(ownerName)
    workload.activeCommitments += 1
    if (timing === 'overdue') workload.overdueCommitments += 1
  }

  const result = [...owners.values()].map((item) => {
    const totalOpenItems = item.activeCases + item.activeCommitments
    const attentionScore = totalOpenItems + item.reviewCases * 2 + item.overdueCommitments * 2
    return { ...item, totalOpenItems, attentionScore }
  })

  return result.sort((a, b) => b.attentionScore - a.attentionScore || a.owner.localeCompare(b.owner))
}

export function deriveEvidenceCoverage(records: RecordRow[]): EvidenceCoverage {
  const withSources = records.filter((record) =>
    Array.isArray(record.sources) && record.sources.some((source) => typeof source === 'string' && source.trim().length > 0),
  ).length
  const totalRecords = records.length
  // A label or legacy numeric proof level is not evidence. Only count a case as
  // independently confirmed when its complete proof packet passes the shared rule.
  const independentlyConfirmed = records.filter((record) =>
    getResolutionProofStatus(record) === 'verified' && hasValidVerificationProof(record),
  ).length
  return {
    totalRecords,
    withSources,
    withoutSources: Math.max(0, totalRecords - withSources),
    independentlyConfirmed,
    sourceCoveragePercent: totalRecords ? Math.round((withSources / totalRecords) * 100) : 0,
  }
}
