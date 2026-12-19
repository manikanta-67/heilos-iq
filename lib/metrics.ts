import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { getCommitmentDeadlineState, getCommitmentTiming } from '@/lib/commitment-logic'
import { isValidIsoInstant } from '@/lib/iso-time'
import { getCommitmentApprovalState } from '@/lib/commitment-approval'

export type ProofBandKey = 'verified' | 'evidence' | 'claimed' | 'unknown'

export type ProofBand = {
  key: ProofBandKey
  label: string
  count: number
  percentage: number
}

export type ProofDistribution = {
  total: number
  bands: ProofBand[]
}

export type ProofLevelBand = {
  level: 0 | 1 | 2 | 3 | 4
  count: number
  percentage: number
}

export type ResolutionProofStatus = 'suggested' | 'attempted' | 'failed' | 'unverified' | 'verified'
export type ResolutionProofBand = {
  key: ResolutionProofStatus
  label: string
  count: number
  percentage: number
}

const RESOLUTION_PROOF_BANDS: ReadonlyArray<{ key: ResolutionProofStatus; label: string }> = [
  { key: 'suggested', label: 'Suggested' },
  { key: 'attempted', label: 'Attempted' },
  { key: 'failed', label: 'Failed' },
  { key: 'unverified', label: 'Unverified' },
  { key: 'verified', label: 'Verified' },
]

/** A verified outcome requires evidence plus an attributable human confirmation event. */
export function hasValidVerificationProof(record: Pick<RecordRow, 'sources' | 'proofConfirmedBy' | 'proofConfirmedAt'>): boolean {
  const hasEvidence = Array.isArray(record.sources)
    && record.sources.some((source) => typeof source === 'string' && source.trim().length > 0)
  const confirmedBy = typeof record.proofConfirmedBy === 'string' && record.proofConfirmedBy.trim().length > 0
  const confirmedAt = isValidIsoInstant(record.proofConfirmedAt)
  return hasEvidence && confirmedBy && confirmedAt
}

/** Resolve the explicit five-stage ladder, conservatively migrating legacy evidence levels.
 * A stored `verified` label without evidence and a human confirmation timestamp is demoted
 * to `unverified`; imported/local storage cannot manufacture a verified outcome by label.
 */
export function getResolutionProofStatus(record: RecordRow): ResolutionProofStatus {
  if (record.resolutionProofStatus) {
    if (record.resolutionProofStatus === 'verified' && !hasValidVerificationProof(record)) return 'unverified'
    return record.resolutionProofStatus
  }
  const status = record.status.trim().toLowerCase()
  if (record.proofLevel === 4 || status.startsWith('independently confirmed')) {
    return hasValidVerificationProof(record) ? 'verified' : 'unverified'
  }
  if (/failed|unsuccessful|did not work/.test(status)) return 'failed'
  if (record.proofLevel === 2 || record.proofLevel === 3 || /evidence|conflict|dispute|unverified|review/.test(status)) return 'unverified'
  if (record.proofLevel === 1 || /attempt|in progress|due today|claimed|completed|resolved|closed/.test(status)) return 'attempted'
  return 'suggested'
}

/** Normalize legacy/imported verification labels that lack an attributable proof packet.
 * The operational case record is preserved, but its resolution claim is demoted to Unverified.
 */
export function normalizeVerificationClaim(record: RecordRow): RecordRow {
  const status = record.status.trim().toLowerCase()
  const claimsVerified = record.resolutionProofStatus === 'verified'
    || record.proofLevel === 4
    || status.startsWith('independently confirmed')
  if (!claimsVerified || hasValidVerificationProof(record)) return record
  return {
    ...record,
    resolutionProofStatus: 'unverified',
    proofLevel: 3,
    status: status.startsWith('independently confirmed') ? 'Unverified outcome' : record.status,
    tone: 'brass',
    proofConfirmedBy: null,
    proofConfirmedAt: null,
  }
}

/** Derive five mutually exclusive, inspectable resolution proof categories. */
export function deriveResolutionProofDistribution(records: RecordRow[]): ResolutionProofBand[] {
  const counts = new Map<ResolutionProofStatus, number>(RESOLUTION_PROOF_BANDS.map((item) => [item.key, 0]))
  for (const record of records) {
    const key = getResolutionProofStatus(record)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return allocatePercentages(RESOLUTION_PROOF_BANDS.map((item) => ({
    key: item.key, label: item.label, count: counts.get(item.key) ?? 0,
  })))
}

function allocatePercentages<T extends { count: number }>(items: T[]): Array<T & { percentage: number }> {
  const total = items.reduce((sum, item) => sum + item.count, 0)
  if (total === 0) return items.map((item) => ({ ...item, percentage: 0 }))
  const ranked = items.map((item, index) => ({
    index, exact: (item.count / total) * 100, remainder: ((item.count / total) * 100) % 1,
  }))
  const result = items.map((item) => ({ ...item, percentage: Math.floor((item.count / total) * 100) }))
  let remaining = 100 - result.reduce((sum, item) => sum + item.percentage, 0)
  ranked.sort((a, b) => b.remainder - a.remainder || a.index - b.index)
  for (let index = 0; remaining > 0; index += 1, remaining -= 1) {
    const row = ranked[index]
    if (row) result[row.index]!.percentage += 1
  }
  return result
}

/** Return per-level counts and whole-number percentages that reconcile to 100%. */
export function deriveProofLevelDistribution(records: RecordRow[]): ProofLevelBand[] {
  const counts = [0, 0, 0, 0, 0]
  for (const record of records) {
    const level = getRecordProofLevel(record)
    counts[level] = (counts[level] ?? 0) + 1
  }
  const total = records.length
  if (!total) return counts.map((_, level) => ({ level: level as ProofLevelBand['level'], count: 0, percentage: 0 }))

  const rows = counts.map((count, level) => ({
    level: level as ProofLevelBand['level'], count, exact: (count / total) * 100,
  }))
  const result: ProofLevelBand[] = rows.map((item) => ({ level: item.level, count: item.count, percentage: Math.floor(item.exact) }))
  const priority = [...rows].sort((a, b) =>
    (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)) || a.level - b.level,
  )
  let remainder = 100 - result.reduce((sum, item) => sum + item.percentage, 0)
  for (let index = 0; remainder > 0; index += 1, remainder -= 1) {
    const ranked = priority[index % priority.length]
    const target = result.find((item) => item.level === ranked?.level)
    if (target) target.percentage += 1
  }
  return result
}

/** Map a proof level to the single chart/analytics category used everywhere. */
export function getProofBandKey(level: number): ProofBandKey {
  if (level === 4) return 'verified'
  if (level === 2 || level === 3) return 'evidence'
  if (level === 1) return 'claimed'
  return 'unknown'
}


export type CommitmentBandKey = 'awaiting-approval' | 'active' | 'overdue' | 'completed' | 'cancelled' | 'missing-deadline' | 'invalid-deadline'

export type CommitmentBand = {
  key: CommitmentBandKey
  label: string
  count: number
  percentage: number
}

/** One precedence-ordered category per commitment; missing and malformed dates stay distinct. */
export function getCommitmentBandKey(
  commitment: CommitmentRecord,
  now: number | Date = Date.now(),
): CommitmentBandKey {
  const status = commitment.status.trim().toLowerCase()
  const approvalState = getCommitmentApprovalState(commitment)
  if (approvalState === 'pending') return 'awaiting-approval'
  if (approvalState === 'rejected') return 'cancelled'
  if (/^(completed|resolved)\b/.test(status)) return 'completed'
  if (/^(cancelled|canceled)\b/.test(status)) return 'cancelled'

  const deadline = getCommitmentDeadlineState(commitment)
  if (deadline.kind === 'missing') return 'missing-deadline'
  if (deadline.kind === 'invalid') return 'invalid-deadline'
  const nowMs = now instanceof Date ? now.getTime() : now
  if (!Number.isFinite(nowMs)) return 'invalid-deadline'
  return deadline.timestamp < nowMs ? 'overdue' : 'active'
}

/** Derive mutually exclusive commitment categories with explicit status precedence. */
export function deriveCommitmentDistribution(
  commitments: CommitmentRecord[],
  now: number | Date = Date.now(),
): CommitmentBand[] {
  const definitions: { key: CommitmentBandKey; label: string }[] = [
    { key: 'awaiting-approval', label: 'Awaiting approval' },
    { key: 'active', label: 'Active' },
    { key: 'overdue', label: 'Overdue' },
    { key: 'completed', label: 'Completed' },
    { key: 'cancelled', label: 'Cancelled' },
    { key: 'missing-deadline', label: 'Missing deadline' },
    { key: 'invalid-deadline', label: 'Invalid deadline' },
  ]
  const counts = new Map<CommitmentBandKey, number>(definitions.map((item) => [item.key, 0]))
  for (const commitment of commitments) {
    const key = getCommitmentBandKey(commitment, now)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return allocatePercentages(definitions.map((item) => ({ ...item, count: counts.get(item.key) ?? 0 })))
}

export type WorkspaceMetrics = {
  customers: number
  openCases: number
  closedCases: number
  openCommitments: number
  overdueCommitments: number
  dueSoonCommitments: number
  needsReview: number
  proofLevels: [number, number, number, number, number]
  proofDistribution: { verified: number; evidence: number; claimed: number; unknown: number }
}

export const isResolvedStatus = (status: string) => /^(closed|completed|resolved|independently confirmed)\b/i.test(status.trim())
export const isOpenCommitmentStatus = (status: string) => !/^(completed|resolved|cancelled|canceled)\b/i.test(status.trim())

/** A resolved item should never remain in the active review queue. */
export function isNeedsReviewRecord(record: RecordRow): boolean {
  if (isResolvedStatus(record.status)) return false
  return /review|evidence|conflict|dispute|unverified/i.test(record.status)
}

/** Keep closed or reviewed conflicts out of active contradiction queues. */
export function isActiveConflictRecord(record: RecordRow): boolean {
  return !isResolvedStatus(record.status) && /conflict|dispute|under review/i.test(record.status)
}

/** Derive the numeric compatibility level from the authoritative five-stage state. */
export function getRecordProofLevel(record: RecordRow): 0 | 1 | 2 | 3 | 4 {
  const status = getResolutionProofStatus(record)
  if (status === 'suggested') return 0
  if (status === 'attempted') return 1
  if (status === 'failed') return 2
  if (status === 'unverified') return 3
  return 4
}

export function getCustomerCaseCounts(customerName: string, records: RecordRow[]) {
  const linked = records.filter((record) => record.customer === customerName)
  const resolved = linked.filter((record) => isResolvedStatus(record.status)).length
  return { open: linked.length - resolved, resolved, total: linked.length }
}

export function formatCustomerCaseCounts(customerName: string, records: RecordRow[]) {
  const counts = getCustomerCaseCounts(customerName, records)
  return `${counts.open} open · ${counts.resolved} resolved`
}

/** Reconcile cached display counts with the actual shared case records. */
export function reconcileCustomerCaseCounts(customers: CustomerRecord[], records: RecordRow[]) {
  return customers.map((customer) => ({
    ...customer,
    cases: formatCustomerCaseCounts(customer.name, records),
  }))
}


/**
 * Derive the four mutually exclusive resolution-proof bands from saved case
 * records. Percentages use largest-remainder allocation so they add to exactly
 * 100 for every non-empty dataset, even when individual bands are small.
 */
export function deriveProofDistribution(records: RecordRow[]): ProofDistribution {
  const levels = [0, 0, 0, 0, 0]
  for (const record of records) {
    const level = getRecordProofLevel(record)
    levels[level] = (levels[level] ?? 0) + 1
  }

  const counts: Record<ProofBandKey, number> = {
    verified: levels[4] ?? 0,
    evidence: (levels[2] ?? 0) + (levels[3] ?? 0),
    claimed: levels[1] ?? 0,
    unknown: levels[0] ?? 0,
  }
  const definitions: { key: ProofBandKey; label: string }[] = [
    { key: 'verified', label: 'Independently confirmed' },
    { key: 'evidence', label: 'Evidence supplied / checked' },
    { key: 'claimed', label: 'Claimed outcome' },
    { key: 'unknown', label: 'Unknown / no proof' },
  ]
  const total = records.length
  if (total === 0) return { total: 0, bands: definitions.map((item) => ({ ...item, count: 0, percentage: 0 })) }

  const raw = definitions.map((item) => ({ ...item, count: counts[item.key], exact: (counts[item.key] / total) * 100 }))
  const bands = raw.map((item) => ({ ...item, percentage: Math.floor(item.exact) }))
  let remainder = 100 - bands.reduce((sum, item) => sum + item.percentage, 0)
  const priority = [...bands].sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)) || definitions.findIndex((item) => item.key === a.key) - definitions.findIndex((item) => item.key === b.key))
  for (let index = 0; remainder > 0; index += 1, remainder -= 1) {
    const item = priority[index % priority.length]
    if (!item) break
    const target = bands.find((band) => band.key === item.key)
    if (target) target.percentage += 1
  }

  return { total, bands: bands.map(({ key, label, count, percentage }) => ({ key, label, count, percentage })) }
}

export function deriveWorkspaceMetrics(
  customers: CustomerRecord[],
  records: RecordRow[],
  commitments: CommitmentRecord[],
  now: number | Date = Date.now(),
): WorkspaceMetrics {
  const proofLevels: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  for (const record of records) {
    const level = getRecordProofLevel(record)
    proofLevels[level] += 1
  }
  const proofDistribution = deriveProofDistribution(records)
  const percentages = Object.fromEntries(proofDistribution.bands.map((band) => [band.key, band.percentage])) as Record<ProofBandKey, number>
  return {
    customers: customers.length,
    openCases: records.filter((record) => !isResolvedStatus(record.status)).length,
    closedCases: records.filter((record) => isResolvedStatus(record.status)).length,
    openCommitments: commitments.filter((item) => !['awaiting-approval', 'completed', 'cancelled'].includes(getCommitmentBandKey(item, now))).length,
    overdueCommitments: commitments.filter((item) => getCommitmentBandKey(item, now) === 'overdue').length,
    dueSoonCommitments: commitments.filter((item) => getCommitmentBandKey(item, now) === 'active' && getCommitmentTiming(item, now) === 'due-soon').length,
    needsReview: records.filter(isNeedsReviewRecord).length,
    proofLevels,
    proofDistribution: percentages,
  }
}

export function getToneForCommitment(status: string): 'sage' | 'brass' | 'copper' | 'neutral' {
  const normalized = status.trim().toLowerCase()
  if (/^(completed|resolved)\b/.test(normalized)) return 'sage'
  if (/^(overdue)\b/.test(normalized) || normalized.includes('conflict')) return 'copper'
  if (/^(open|cancelled|canceled)\b/.test(normalized)) return 'neutral'
  return 'brass'
}
