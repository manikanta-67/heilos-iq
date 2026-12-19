import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { getCommitmentDueTimestamp } from '@/lib/commitment-logic'
import { formatCustomerCaseCounts, getRecordProofLevel, hasValidVerificationProof, isResolvedStatus } from '@/lib/metrics'
import { isValidIsoInstant } from '@/lib/iso-time'

export type WorkspaceHealthSeverity = 'critical' | 'warning' | 'info'
export type WorkspaceHealthModule = 'Customers' | 'Support inbox' | 'Promise ledger' | 'Resolution intelligence' | 'Security & audit'

export type WorkspaceHealthIssue = {
  id: string
  code: string
  severity: WorkspaceHealthSeverity
  module: WorkspaceHealthModule
  title: string
  detail: string
  recommendation: string
  entityId?: string
}

export type WorkspaceHealthReport = {
  score: number
  grade: 'Excellent' | 'Good' | 'Needs attention' | 'Action required'
  issues: WorkspaceHealthIssue[]
  critical: number
  warnings: number
  information: number
  checked: { customers: number; cases: number; commitments: number }
}

type WorkspaceInput = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function addIssue(issues: WorkspaceHealthIssue[], issue: WorkspaceHealthIssue): void {
  issues.push(issue)
}

/**
 * Data hygiene diagnostics for the local demonstration workspace. This is not
 * a security certification, legal compliance scan, or backend integrity check.
 */
export function deriveWorkspaceHealth(data: WorkspaceInput): WorkspaceHealthReport {
  const issues: WorkspaceHealthIssue[] = []
  const customerByName = new Map<string, CustomerRecord>()
  const caseIds = new Set<string>()
  const commitmentKeys = new Set<string>()
  const knownCustomers = new Set(data.customers.map((customer) => normalize(customer.name)))

  for (const customer of data.customers) {
    const key = normalize(customer.name)
    if (!key) {
      addIssue(issues, { id: 'customer:blank-name', code: 'blank-customer-name', severity: 'critical', module: 'Customers', title: 'Customer without a name', detail: 'A customer record has an empty display name.', recommendation: 'Add a canonical customer name or remove the invalid sample record.' })
      continue
    }
    if (customerByName.has(key)) {
      addIssue(issues, { id: `customer:duplicate:${key}`, code: 'duplicate-customer', severity: 'critical', module: 'Customers', title: 'Duplicate customer identity', detail: `More than one customer profile uses the name “${customer.name}”.`, recommendation: 'Merge duplicate profiles and reconcile linked case and commitment references.', entityId: customer.name })
    } else customerByName.set(key, customer)
  }

  for (const record of data.records) {
    const id = normalize(record.id)
    if (!id || caseIds.has(id)) {
      addIssue(issues, { id: `case:duplicate:${id || 'blank'}`, code: 'duplicate-case-id', severity: 'critical', module: 'Support inbox', title: 'Case identifier is missing or duplicated', detail: `Case identifier “${record.id || 'blank'}” is not unique.`, recommendation: 'Assign a unique immutable case identifier before exporting or synchronising this record.', entityId: record.id })
    }
    caseIds.add(id)
    if (!knownCustomers.has(normalize(record.customer))) {
      addIssue(issues, { id: `case:orphan:${record.id}`, code: 'orphan-case', severity: 'critical', module: 'Support inbox', title: 'Case references an unknown customer', detail: `${record.id} points to “${record.customer}”, which is not in the customer directory.`, recommendation: 'Restore the customer profile or reassign this case to an existing customer.', entityId: record.id })
    }
    if ((record.resolutionProofStatus === 'verified' || record.proofLevel === 4 || record.status.trim().toLowerCase().startsWith('independently confirmed')) && !hasValidVerificationProof(record)) {
      addIssue(issues, { id: `case:proof-source:${record.id}`, code: 'invalid-verification-proof', severity: 'warning', module: 'Resolution intelligence', title: 'Verification claim is missing its proof packet', detail: `${record.id} is labelled verified but does not include a non-empty evidence reference, named human confirmer and valid ISO confirmation timestamp. The analytics engine will classify it as Unverified.`, recommendation: 'Attach supporting evidence, identify the human confirmer and save the confirmation timestamp, or retain the record as Unverified.', entityId: record.id })
    }
    if (record.updatedAt && !isValidIsoInstant(record.updatedAt)) {
      addIssue(issues, { id: `case:date:${record.id}`, code: 'invalid-case-timestamp', severity: 'warning', module: 'Support inbox', title: 'Case update timestamp is invalid', detail: `${record.id} contains an update timestamp that cannot be parsed.`, recommendation: 'Replace the timestamp with a valid ISO-8601 instant.', entityId: record.id })
    }
  }

  for (const commitment of data.commitments) {
    const key = `${normalize(commitment.customer)}\u0000${normalize(commitment.promise)}`
    if (commitmentKeys.has(key)) {
      addIssue(issues, { id: `promise:duplicate:${key}`, code: 'duplicate-commitment', severity: 'warning', module: 'Promise ledger', title: 'Duplicate commitment identity', detail: `“${commitment.promise}” appears more than once for ${commitment.customer}.`, recommendation: 'Confirm whether these are separate obligations; otherwise consolidate the duplicate commitment.', entityId: commitment.promise })
    }
    commitmentKeys.add(key)
    if (!knownCustomers.has(normalize(commitment.customer))) {
      addIssue(issues, { id: `promise:orphan:${key}`, code: 'orphan-commitment', severity: 'critical', module: 'Promise ledger', title: 'Commitment references an unknown customer', detail: `“${commitment.promise}” is assigned to “${commitment.customer}”, which is not in the customer directory.`, recommendation: 'Restore the customer or reassign the commitment to a valid customer profile.', entityId: commitment.promise })
    }
    if (commitment.dueAt && getCommitmentDueTimestamp(commitment) === null) {
      addIssue(issues, { id: `promise:date:${key}`, code: 'invalid-deadline', severity: 'warning', module: 'Promise ledger', title: 'Commitment deadline is invalid', detail: `“${commitment.promise}” has a deadline that cannot be interpreted.`, recommendation: 'Save a valid date and time in the workspace timezone.', entityId: commitment.promise })
    }
    if (!commitment.dueAt && getCommitmentDueTimestamp(commitment) === null) {
      addIssue(issues, { id: `promise:unscheduled:${key}`, code: 'missing-deadline', severity: 'info', module: 'Promise ledger', title: 'Commitment has no trackable deadline', detail: `“${commitment.promise}” is not eligible for deadline-based escalation.`, recommendation: 'Add a due date when the customer commitment has a time-bound expectation.', entityId: commitment.promise })
    }
  }

  const attemptIds = new Map<string, string>()
  for (const record of data.records) {
    const attempts = record.attempts ?? []
    for (const attempt of attempts) {
      const attemptKey = normalize(attempt.id)
      const existingAttemptCase = attemptKey ? attemptIds.get(attemptKey) : undefined
      if (!attemptKey || existingAttemptCase) {
        addIssue(issues, { id: `case:attempt-duplicate:${record.id}:${attemptKey || 'blank'}`, code: 'duplicate-attempt-id', severity: 'warning', module: 'Support inbox', title: 'Troubleshooting attempt identifier is duplicated', detail: existingAttemptCase ? `Attempt ${attempt.id} appears in both ${existingAttemptCase} and ${record.id}.` : `${record.id} contains an attempt without an identifier.`, recommendation: 'Assign every troubleshooting attempt a unique immutable identifier across the workspace.', entityId: record.id })
      } else {
        attemptIds.set(attemptKey, record.id)
      }
      if (!isValidIsoInstant(attempt.at)) {
        addIssue(issues, { id: `case:attempt-date:${record.id}:${attempt.id}`, code: 'invalid-attempt-timestamp', severity: 'warning', module: 'Support inbox', title: 'Troubleshooting attempt timestamp is invalid', detail: `${attempt.id} has a timestamp that cannot be parsed.`, recommendation: 'Save the attempt time as a valid ISO-8601 instant.', entityId: record.id })
      }
    }
    const repeatedFailures = attempts.filter((attempt) => attempt.outcome === 'failed').length
    if (repeatedFailures >= 2 && !isResolvedStatus(record.status)) {
      addIssue(issues, { id: `case:repeat-failure:${record.id}`, code: 'repeated-failed-attempts', severity: 'warning', module: 'Support inbox', title: 'Repeated troubleshooting attempts have failed', detail: `${record.id} has ${repeatedFailures} failed attempts recorded and is not resolved.`, recommendation: 'Escalate to a senior owner or change the troubleshooting approach; do not repeat the same action without new evidence.', entityId: record.id })
    }
  }

  for (const customer of data.customers) {
    const expected = formatCustomerCaseCounts(customer.name, data.records)
    if (customer.cases !== expected) {
      addIssue(issues, { id: `customer:count:${normalize(customer.name)}`, code: 'stale-customer-case-count', severity: 'warning', module: 'Customers', title: 'Customer case summary is out of date', detail: `${customer.name} shows “${customer.cases}” but linked case records calculate to “${expected}”.`, recommendation: 'Reconcile the customer summary with its linked case records.', entityId: customer.name })
    }
  }

  const critical = issues.filter((issue) => issue.severity === 'critical').length
  const warnings = issues.filter((issue) => issue.severity === 'warning').length
  const information = issues.filter((issue) => issue.severity === 'info').length
  const score = Math.max(0, Math.min(100, 100 - critical * 18 - warnings * 7 - information * 1))
  const grade = score >= 95 ? 'Excellent' : score >= 80 ? 'Good' : score >= 60 ? 'Needs attention' : 'Action required'

  return {
    score,
    grade,
    issues: issues.sort((a, b) => severityWeight(a.severity) - severityWeight(b.severity) || a.title.localeCompare(b.title)),
    critical,
    warnings,
    information,
    checked: { customers: data.customers.length, cases: data.records.length, commitments: data.commitments.length },
  }
}

function severityWeight(severity: WorkspaceHealthSeverity): number {
  return severity === 'critical' ? 0 : severity === 'warning' ? 1 : 2
}

export function getHealthSeverityLabel(severity: WorkspaceHealthSeverity): string {
  return severity === 'critical' ? 'Critical' : severity === 'warning' ? 'Review' : 'Info'
}

export function getProofSourceCoverage(records: RecordRow[]): number {
  if (records.length === 0) return 0
  const withSource = records.filter((record) => (record.sources?.filter((source) => source.trim().length > 0).length ?? 0) > 0)
  return Math.round((withSource.length / records.length) * 100)
}

export function getAverageProofLevel(records: RecordRow[]): number {
  if (!records.length) return 0
  return Number((records.reduce((total, record) => total + getRecordProofLevel(record), 0) / records.length).toFixed(2))
}
