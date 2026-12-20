'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  commitments as seededCommitments,
  customers as seededCustomers,
  records as seededRecords,
  type CommitmentRecord,
  type CustomerRecord,
  type RecordRow,
  type Tone,
  type TroubleshootingAttempt,
  type ConflictReviewOutcome,
  type ConflictReviewDecision,
} from '@/lib/demo-data'
import { hasValidVerificationProof, normalizeVerificationClaim, reconcileCustomerCaseCounts } from '@/lib/metrics'
import { isValidIsoInstant } from '@/lib/iso-time'
import { asPendingCommitment, canEditCommitmentDetails, containsApprovalDecisionFields, transitionCommitmentApproval, type CommitmentApprovalDecision } from '@/lib/commitment-approval'
import { createCustomerTransaction, normalizeCommitmentCustomerReferences, normalizeRecordCustomerReferences, resolveCustomerReference, updateCustomerTransaction, upsertWorkspaceCommitmentTransaction, upsertWorkspaceRecordTransaction, updateWorkspaceCommitmentTransaction } from '@/lib/workspace-transactions'
import { appendAuditEvent, createAuditEvent, isAuditEvent, resolveAuditActor, seededAuditEvents, type AuditEvent, type AuditSeverity } from '@/lib/audit'
import { validateWorkspaceImport } from '@/lib/workspace-import'
import { applyConflictReview, isConflictReviewDecision } from '@/lib/contradiction-review'

export type DemoStorageStatus = 'loading' | 'saved' | 'unavailable' | 'quota-exceeded'

type DemoDataSnapshot = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
  auditEvents: AuditEvent[]
}

type DemoDataContextValue = DemoDataSnapshot & {
  hydrated: boolean
  storageStatus: DemoStorageStatus
  addCustomer: (customer: CustomerRecord) => boolean
  updateCustomer: (name: string, changes: Partial<CustomerRecord>) => boolean
  addRecord: (record: RecordRow) => boolean
  addCommitment: (commitment: CommitmentRecord) => boolean
  updateCommitment: (promise: string, customer: string, changes: Partial<CommitmentRecord>) => boolean
  decideCommitmentApproval: (promise: string, customer: string, decision: CommitmentApprovalDecision, reviewer: string, reason?: string) => boolean
  updateRecord: (id: string, changes: Partial<RecordRow>) => boolean
  decideConflictReview: (id: string, outcome: ConflictReviewOutcome, reviewer: string, rationale: string, selectedSourceRef?: string) => { ok: true; decision: ConflictReviewDecision } | { ok: false; reason: string }
  recordActivity: (action: string, entityType: AuditEvent['entityType'], entityId: string, summary: string, severity?: AuditSeverity) => void
  resetDemoData: () => void
  exportSnapshot: () => DemoDataSnapshot
  importSnapshot: (json: string) => { ok: true; counts: { customers: number; records: number; commitments: number; auditEvents: number } } | { ok: false; reason: string }
}

const STORAGE_KEY = 'heilos-iq-demo-data-v3'
const PREVIOUS_STORAGE_KEYS = ['heilos-iq-demo-data-v2', 'heilos-iq-demo-data-v1', 'heilos-recalliq-demo-data-v1']
const DemoDataContext = createContext<DemoDataContextValue | null>(null)

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isTone(value: unknown): value is Tone {
  return value === 'sage' || value === 'brass' || value === 'copper' || value === 'neutral'
}

function isBoundedText(value: unknown, maximum = 500): value is string {
  return typeof value === 'string' && value.length <= maximum
}

function isCustomer(value: unknown): value is CustomerRecord {
  if (!isObject(value)) return false
  return isBoundedText(value.name, 120) && value.name.trim().length > 0
    && isBoundedText(value.initials, 8) && value.initials.trim().length > 0
    && isBoundedText(value.tier, 60)
    && isBoundedText(value.cases, 80)
    && isBoundedText(value.health, 60)
    && isBoundedText(value.last, 100)
    && isBoundedText(value.owner, 120) && value.owner.trim().length > 0
    && isTone(value.tone)
    && (value.email === undefined || isBoundedText(value.email, 254))
    && (value.phone === undefined || isBoundedText(value.phone, 40))
}

function isTroubleshootingAttempt(value: unknown): value is TroubleshootingAttempt {
  if (!isObject(value)) return false
  const validOutcome = ['attempted', 'failed', 'unverified'].includes(String(value.outcome))
  const validEvidence = value.evidenceRefs === undefined || (Array.isArray(value.evidenceRefs) && value.evidenceRefs.length <= 10 && value.evidenceRefs.every((item) => isBoundedText(item, 300) && item.trim().length > 0))
  return isBoundedText(value.id, 100) && value.id.trim().length > 0
    && isValidIsoInstant(value.at)
    && isBoundedText(value.actor, 120) && value.actor.trim().length > 0
    && isBoundedText(value.action, 240) && value.action.trim().length > 0
    && validOutcome && isBoundedText(value.detail, 1_000) && validEvidence
}

function isRecord(value: unknown): value is RecordRow {
  if (!isObject(value)) return false
  const validProofLevel = value.proofLevel === undefined || (Number.isInteger(value.proofLevel) && [0, 1, 2, 3, 4].includes(value.proofLevel as number))
  const validResolutionProofStatus = value.resolutionProofStatus === undefined || ['suggested', 'attempted', 'failed', 'unverified', 'verified'].includes(String(value.resolutionProofStatus))
  const validSources = value.sources === undefined || (Array.isArray(value.sources) && value.sources.length <= 20 && value.sources.every((item) => isBoundedText(item, 500)))
  const validConfirmation = (value.proofConfirmedBy === undefined || value.proofConfirmedBy === null || isBoundedText(value.proofConfirmedBy, 120))
    && (value.proofConfirmedAt === undefined || value.proofConfirmedAt === null || (isBoundedText(value.proofConfirmedAt, 64) && Number.isFinite(Date.parse(value.proofConfirmedAt))))
  const validAttempts = value.attempts === undefined || (Array.isArray(value.attempts) && value.attempts.length <= 100 && value.attempts.every(isTroubleshootingAttempt))
  const validConflictReviews = value.conflictReviews === undefined || (Array.isArray(value.conflictReviews) && value.conflictReviews.length <= 20 && value.conflictReviews.every(isConflictReviewDecision)
    && value.conflictReviews.every((review) => review.selectedSourceRef === undefined || (Array.isArray(value.sources) && value.sources.some((source) => source === review.selectedSourceRef))))
  return isBoundedText(value.id, 80) && value.id.trim().length > 0
    && isBoundedText(value.title, 240) && value.title.trim().length > 0
    && isBoundedText(value.customer, 120) && value.customer.trim().length > 0
    && isBoundedText(value.detail, 2000)
    && isBoundedText(value.owner, 120) && value.owner.trim().length > 0
    && isBoundedText(value.status, 80) && value.status.trim().length > 0
    && isBoundedText(value.date, 100)
    && (value.updatedAt === undefined || (isBoundedText(value.updatedAt, 64) && Number.isFinite(Date.parse(value.updatedAt))))
    && isTone(value.tone) && validProofLevel && validResolutionProofStatus && validSources && validConfirmation && validAttempts && validConflictReviews
}

function isCommitment(value: unknown): value is CommitmentRecord {
  if (!isObject(value)) return false
  const validDueAt = value.dueAt === undefined || (isBoundedText(value.dueAt, 64) && isValidIsoInstant(value.dueAt))
  const validApprovalStatus = value.approvalStatus === undefined || ['pending', 'approved', 'rejected'].includes(String(value.approvalStatus))
  const validApprovalActor = value.approvalActor === undefined || (isBoundedText(value.approvalActor, 120) && value.approvalActor.trim().length > 0)
  const validApprovalAt = value.approvalAt === undefined || (isBoundedText(value.approvalAt, 64) && isValidIsoInstant(value.approvalAt))
  const validApprovalNote = value.approvalNote === undefined || isBoundedText(value.approvalNote, 500)
  const decided = value.approvalStatus === 'approved' || value.approvalStatus === 'rejected'
  const completeDecision = !decided || (validApprovalActor && typeof value.approvalActor === 'string' && Boolean(value.approvalActor.trim()) && validApprovalAt && typeof value.approvalAt === 'string')
  const normalizedStatus = String(value.status).trim().toLowerCase()
  const pendingState = value.approvalStatus !== 'pending' || /^(awaiting approval|awaiting review|pending approval)$/.test(normalizedStatus)
  const rejectedState = value.approvalStatus !== 'rejected' || (/^(cancelled|canceled)$/.test(normalizedStatus) && typeof value.approvalNote === 'string' && value.approvalNote.trim().length >= 8)
  const approvedState = value.approvalStatus !== 'approved' || !/^(awaiting approval|awaiting review|pending approval)$/.test(normalizedStatus)
  return isBoundedText(value.promise, 240) && value.promise.trim().length > 0
    && isBoundedText(value.customer, 120) && value.customer.trim().length > 0
    && isBoundedText(value.owner, 120) && value.owner.trim().length > 0
    && isBoundedText(value.due, 100) && value.due.trim().length > 0
    && isBoundedText(value.status, 80) && value.status.trim().length > 0
    && isTone(value.tone) && validDueAt && validApprovalStatus && validApprovalActor && validApprovalAt && validApprovalNote && completeDecision && pendingState && rejectedState && approvedState
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const value = key(item).trim().toLocaleLowerCase()
    if (!value || seen.has(value)) return false
    seen.add(value)
    return true
  })
}

function parseStoredSnapshot(raw: string | null): Partial<DemoDataSnapshot> | null {
  try {
    if (!raw || raw.length > 5_000_000) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isObject(parsed)) return null
    const customers = Array.isArray(parsed.customers) ? uniqueBy(parsed.customers.filter(isCustomer).slice(0, 500), (item) => item.name) : undefined
    const canonicalCustomers = customers ?? seededCustomers
    const records = Array.isArray(parsed.records)
      ? normalizeRecordCustomerReferences(canonicalCustomers, uniqueBy(parsed.records.filter(isRecord).slice(0, 2_000), (item) => item.id).map(normalizeVerificationClaim))
      : undefined
    const commitments = Array.isArray(parsed.commitments)
      ? normalizeCommitmentCustomerReferences(canonicalCustomers, uniqueBy(parsed.commitments.filter(isCommitment).slice(0, 2_000), (item) => `${item.customer}\u0000${item.promise}`))
      : undefined
    const auditEvents = Array.isArray(parsed.auditEvents) ? uniqueBy(parsed.auditEvents.filter(isAuditEvent).slice(0, 500), (item) => item.id) : undefined
    return {
      ...(customers ? { customers } : {}),
      ...(records ? { records } : {}),
      ...(commitments ? { commitments } : {}),
      ...(auditEvents ? { auditEvents } : {}),
    }
  } catch {
    return null
  }
}

function readStoredSnapshot(): Partial<DemoDataSnapshot> | null {
  try {
    const current = parseStoredSnapshot(window.localStorage.getItem(STORAGE_KEY))
    if (current) return current
    for (const key of PREVIOUS_STORAGE_KEYS) {
      const previous = parseStoredSnapshot(window.localStorage.getItem(key))
      if (previous) return previous
    }
    return null
  } catch {
    return null
  }
}

export function DemoDataProvider({ children }: { children: ReactNode }) {
  const [customerData, setCustomerData] = useState<CustomerRecord[]>(seededCustomers)
  const [recordData, setRecordData] = useState<RecordRow[]>(seededRecords)
  const [commitmentData, setCommitmentData] = useState<CommitmentRecord[]>(seededCommitments)
  const [auditData, setAuditData] = useState<AuditEvent[]>(seededAuditEvents)
  const [hydrated, setHydrated] = useState(false)
  const [storageStatus, setStorageStatus] = useState<DemoStorageStatus>('loading')
  const recordsRef = useRef<RecordRow[]>(seededRecords)
  const customersRef = useRef<CustomerRecord[]>(seededCustomers)
  const commitmentsRef = useRef<CommitmentRecord[]>(seededCommitments)

  const logEvent = useCallback((
    action: string,
    entityType: AuditEvent['entityType'],
    entityId: string,
    summary: string,
    severity: AuditSeverity = 'info',
  ) => {
    let settings: string | null = null
    try {
      settings = typeof window === 'undefined' ? null : window.localStorage.getItem('heilos-iq-settings-v1')
    } catch {
      settings = null
    }
    const actor = resolveAuditActor(settings)
    const event = createAuditEvent({ actor, action, entityType, entityId, summary, severity })
    setAuditData((current) => appendAuditEvent(current, event))
  }, [])
  const recordActivity = useCallback((
    action: string,
    entityType: AuditEvent['entityType'],
    entityId: string,
    summary: string,
    severity: AuditSeverity = 'info',
  ) => logEvent(action, entityType, entityId, summary, severity), [logEvent])

  useEffect(() => {
    let storageAvailable = true
    try {
      // Accessing the storage getter itself can throw in privacy-restricted contexts.
      window.localStorage.getItem(STORAGE_KEY)
    } catch {
      storageAvailable = false
    }
    const stored = readStoredSnapshot()
    setStorageStatus(storageAvailable ? 'saved' : 'unavailable')
    const nextCustomers = stored?.customers ?? seededCustomers
    const nextRecords = stored?.records ?? seededRecords
    setCustomerData(reconcileCustomerCaseCounts(nextCustomers, nextRecords))
    recordsRef.current = nextRecords
    customersRef.current = reconcileCustomerCaseCounts(nextCustomers, nextRecords)
    commitmentsRef.current = stored?.commitments ?? seededCommitments
    setRecordData(nextRecords)
    if (stored?.commitments) setCommitmentData(stored.commitments)
    if (stored?.auditEvents) setAuditData(stored.auditEvents)
    setHydrated(true)
  }, [])

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return
      const snapshot = parseStoredSnapshot(event.key === null ? null : event.newValue)
      const nextCustomers = snapshot?.customers ?? seededCustomers
      const nextRecords = snapshot?.records ?? seededRecords
      recordsRef.current = nextRecords
      customersRef.current = reconcileCustomerCaseCounts(nextCustomers, nextRecords)
      commitmentsRef.current = snapshot?.commitments ?? seededCommitments
      setRecordData(nextRecords)
      setCustomerData(customersRef.current)
      setCommitmentData(commitmentsRef.current)
      setAuditData(snapshot?.auditEvents ?? seededAuditEvents)
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  useEffect(() => {
    recordsRef.current = recordData
    customersRef.current = customerData
    commitmentsRef.current = commitmentData
  }, [recordData, customerData, commitmentData])

  useEffect(() => {
    if (!hydrated) return
    try {
      const snapshot: DemoDataSnapshot = {
        customers: customerData,
        records: recordData,
        commitments: commitmentData,
        auditEvents: auditData.slice(0, 500),
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
      setStorageStatus('saved')
    } catch (error) {
      // The UI must distinguish a durable browser save from an in-memory-only update.
      const quotaExceeded = error instanceof DOMException
        && (error.name === 'QuotaExceededError' || error.code === 22 || error.code === 1014)
      setStorageStatus(quotaExceeded ? 'quota-exceeded' : 'unavailable')
    }
  }, [customerData, recordData, commitmentData, auditData, hydrated])

  const addCustomer = useCallback((customer: CustomerRecord): boolean => {
    const transaction = createCustomerTransaction(customersRef.current, recordsRef.current, customer)
    if (!transaction.ok) return false
    customersRef.current = transaction.value
    setCustomerData(transaction.value)
    logEvent('Customer created', 'Customer', customer.name.trim(), `Created ${customer.tier.toLowerCase()} customer profile owned by ${customer.owner}.`, 'success')
    return true
  }, [logEvent])

  const updateCustomer = useCallback((name: string, changes: Partial<CustomerRecord>): boolean => {
    const transaction = updateCustomerTransaction({
      customers: customersRef.current,
      records: recordsRef.current,
      commitments: commitmentsRef.current,
    }, name, changes)
    if (!transaction.ok) return false
    customersRef.current = transaction.value.customers
    recordsRef.current = transaction.value.records
    commitmentsRef.current = transaction.value.commitments
    setCustomerData(transaction.value.customers)
    setRecordData(transaction.value.records)
    setCommitmentData(transaction.value.commitments)
    const nextName = transaction.value.customers.find((item) => item.name.trim().toLocaleLowerCase() === (changes.name ?? name).trim().toLocaleLowerCase())?.name ?? name
    logEvent(nextName !== name ? 'Customer renamed' : 'Customer profile updated', 'Customer', nextName, nextName !== name
      ? `Renamed ${name} to ${nextName}; linked case and commitment references were updated.`
      : 'Updated customer contact or relationship settings.')
    return true
  }, [logEvent])

  const addRecord = useCallback((record: RecordRow): boolean => {
    const nextRecord = { ...record, updatedAt: new Date().toISOString() }
    const transaction = upsertWorkspaceRecordTransaction({
      customers: customersRef.current,
      records: recordsRef.current,
      commitments: commitmentsRef.current,
    }, nextRecord)
    if (!transaction.ok) return false
    recordsRef.current = transaction.value.records
    customersRef.current = transaction.value.customers
    setRecordData(transaction.value.records)
    setCustomerData(transaction.value.customers)
    logEvent(transaction.operation === 'updated' ? 'Case updated' : 'Case created', 'Case', nextRecord.id, `${nextRecord.title} · ${transaction.value.records[0]?.customer ?? nextRecord.customer}`, transaction.operation === 'created' ? 'success' : 'info')
    return true
  }, [logEvent])

  const addCommitment = useCallback((commitment: CommitmentRecord): boolean => {
    // All newly-created promises enter the ledger as suggestions, never as active commitments.
    const candidate = asPendingCommitment(commitment)
    const transaction = upsertWorkspaceCommitmentTransaction(customersRef.current, commitmentsRef.current, candidate)
    if (!transaction.ok) return false
    commitmentsRef.current = transaction.value
    setCommitmentData(transaction.value)
    const canonicalCustomer = resolveCustomerReference(customersRef.current, candidate.customer) ?? candidate.customer
    logEvent(transaction.operation === 'updated' ? 'Commitment updated' : 'Promise suggested', 'Commitment', candidate.promise.trim(), `${canonicalCustomer} · owner ${candidate.owner} · awaiting human approval`, transaction.operation === 'created' ? 'info' : 'info')
    return true
  }, [logEvent])

  const updateCommitment = useCallback((promise: string, customer: string, changes: Partial<CommitmentRecord>): boolean => {
    // Approval fields and non-approved suggestions are deliberately excluded from generic edits.
    const existing = commitmentsRef.current.find((item) => item.promise.trim().toLocaleLowerCase() === promise.trim().toLocaleLowerCase()
      && item.customer.trim().toLocaleLowerCase() === customer.trim().toLocaleLowerCase())
    if (!existing || !canEditCommitmentDetails(existing) || containsApprovalDecisionFields(changes)) return false
    if (changes.status && /^(awaiting approval|awaiting review|pending approval)$/i.test(changes.status.trim())) return false
    const transaction = updateWorkspaceCommitmentTransaction(customersRef.current, commitmentsRef.current, promise, customer, changes)
    if (!transaction.ok) return false
    commitmentsRef.current = transaction.value
    setCommitmentData(transaction.value)
    const current = transaction.value.find((item) => item.promise.trim().toLocaleLowerCase() === (changes.promise?.trim() || promise).toLocaleLowerCase()
      && item.customer.trim().toLocaleLowerCase() === (changes.customer?.trim() || customer).trim().toLocaleLowerCase())
    logEvent('Commitment updated', 'Commitment', changes.promise?.trim() || promise, `${current?.customer ?? customer} · changed ${Object.keys(changes).join(', ') || 'details'}.`)
    return true
  }, [logEvent])

  const decideCommitmentApproval = useCallback((promise: string, customer: string, decision: CommitmentApprovalDecision, reviewer: string, reason = ''): boolean => {
    const current = commitmentsRef.current.find((item) => item.promise.trim().toLocaleLowerCase() === promise.trim().toLocaleLowerCase()
      && item.customer.trim().toLocaleLowerCase() === customer.trim().toLocaleLowerCase())
    if (!current) return false
    const transition = transitionCommitmentApproval(current, decision, reviewer, new Date().toISOString(), reason)
    if (!transition.ok) return false
    const transaction = updateWorkspaceCommitmentTransaction(customersRef.current, commitmentsRef.current, current.promise, current.customer, transition.value)
    if (!transaction.ok) return false
    commitmentsRef.current = transaction.value
    setCommitmentData(transaction.value)
    const action = decision === 'approve' ? 'Promise approved' : 'Promise rejected'
    logEvent(action, 'Commitment', current.promise, `${current.customer} · reviewed by ${reviewer.trim()}${reason.trim() ? ` · ${reason.trim()}` : ''}`, decision === 'approve' ? 'success' : 'attention')
    return true
  }, [logEvent])

  const updateRecord = useCallback((id: string, changes: Partial<RecordRow>): boolean => {
    if (Object.prototype.hasOwnProperty.call(changes, 'conflictReviews')) return false
    const existing = recordsRef.current.find((item) => item.id === id)
    if (!existing) return false
    const requestedCustomer = changes.customer?.trim()
    const canonicalCustomer = requestedCustomer
      ? resolveCustomerReference(customersRef.current, requestedCustomer) ?? undefined
      : undefined
    if (requestedCustomer && !canonicalCustomer) return false
    const requested = { ...existing, ...changes, ...(canonicalCustomer ? { customer: canonicalCustomer } : {}), updatedAt: new Date().toISOString() }
    const claimsVerified = requested.resolutionProofStatus === 'verified' || requested.proofLevel === 4 || requested.status.trim().toLowerCase().startsWith('independently confirmed')
    if (claimsVerified && !hasValidVerificationProof(requested)) return false
    const updated = normalizeVerificationClaim(requested)
    if (!isRecord(updated)) return false
    const nextRecords = recordsRef.current.map((item) => item.id === id ? updated : item)
    recordsRef.current = nextRecords
    customersRef.current = reconcileCustomerCaseCounts(customersRef.current, nextRecords)
    setRecordData(nextRecords)
    setCustomerData(customersRef.current)
    const severity: AuditSeverity = isAttentionStatus(updated.status) ? 'attention' : isResolvedLike(updated.status) ? 'success' : 'info'
    logEvent('Case updated', 'Case', id, `${updated.title} · status ${updated.status}.`, severity)
    return true
  }, [logEvent])

  const decideConflictReview = useCallback((id: string, outcome: ConflictReviewOutcome, reviewer: string, rationale: string, selectedSourceRef?: string): { ok: true; decision: ConflictReviewDecision } | { ok: false; reason: string } => {
    const current = recordsRef.current.find((item) => item.id === id)
    if (!current) return { ok: false, reason: 'The selected case no longer exists in the current workspace.' }
    const transition = applyConflictReview(current, {
      outcome, reviewer, rationale,
      ...(selectedSourceRef ? { selectedSourceRef } : {}),
      reviewedAt: new Date().toISOString(),
    })
    if (!transition.ok) return transition
    const nextRecords = recordsRef.current.map((item) => item.id === id ? transition.record : item)
    recordsRef.current = nextRecords
    customersRef.current = reconcileCustomerCaseCounts(customersRef.current, nextRecords)
    setRecordData(nextRecords)
    setCustomerData(customersRef.current)
    const severity: AuditSeverity = outcome === 'confirmed-conflict' ? 'attention' : outcome === 'insufficient-evidence' ? 'attention' : 'success'
    logEvent('Conflict review recorded', 'Case', id, `${current.title} · ${outcome} · reviewed by ${transition.decision.reviewer}: ${transition.decision.rationale}`, severity)
    return { ok: true, decision: transition.decision }
  }, [logEvent])

  const resetDemoData = useCallback(() => {
    recordsRef.current = seededRecords
    customersRef.current = seededCustomers
    commitmentsRef.current = seededCommitments
    setCustomerData(seededCustomers)
    setRecordData(seededRecords)
    setCommitmentData(seededCommitments)
    let settings: string | null = null
    try { settings = window.localStorage.getItem('heilos-iq-settings-v1') } catch { settings = null }
    setAuditData(appendAuditEvent(seededAuditEvents, createAuditEvent({
      actor: resolveAuditActor(settings),
      action: 'Demo workspace reset',
      entityType: 'Workspace',
      entityId: 'HEILOS IQ demo workspace',
      summary: 'Restored the bundled fictional customer, case and commitment records.',
      severity: 'info',
    })))
    try {
      PREVIOUS_STORAGE_KEYS.forEach((key) => window.localStorage.removeItem(key))
    } catch {
      // The current in-memory seed snapshot remains available.
    }
  }, [])

  const exportSnapshot = useCallback((): DemoDataSnapshot => ({
    customers: customerData,
    records: recordData,
    commitments: commitmentData,
    auditEvents: auditData,
  }), [customerData, recordData, commitmentData, auditData])

  const importSnapshot = useCallback((json: string) => {
    const validation = validateWorkspaceImport(json)
    if (!validation.ok) return validation
    const imported = validation.snapshot
    customersRef.current = imported.customers
    recordsRef.current = imported.records
    commitmentsRef.current = imported.commitments
    setCustomerData(imported.customers)
    setRecordData(imported.records)
    setCommitmentData(imported.commitments)
    setAuditData(imported.auditEvents)
    logEvent(
      'Workspace snapshot imported',
      'Workspace',
      'HEILOS IQ demo workspace',
      `Imported ${validation.counts.customers} customers, ${validation.counts.records} cases, ${validation.counts.commitments} commitments and ${validation.counts.auditEvents} activity events.`,
      'success',
    )
    return { ok: true as const, counts: validation.counts }
  }, [logEvent])

  const value = useMemo(() => ({
    customers: customerData,
    records: recordData,
    commitments: commitmentData,
    auditEvents: auditData,
    hydrated,
    storageStatus,
    addCustomer,
    updateCustomer,
    addRecord,
    addCommitment,
    updateCommitment,
    decideCommitmentApproval,
    updateRecord,
    decideConflictReview,
    recordActivity,
    resetDemoData,
    exportSnapshot,
    importSnapshot,
  }), [customerData, recordData, commitmentData, auditData, hydrated, storageStatus, addCustomer, updateCustomer, addRecord, addCommitment, updateCommitment, decideCommitmentApproval, updateRecord, decideConflictReview, recordActivity, resetDemoData, exportSnapshot, importSnapshot])

  return <DemoDataContext.Provider value={value}>{children}</DemoDataContext.Provider>
}

function isAttentionStatus(value: string): boolean {
  return /conflict|dispute|overdue|needs review|unverified/i.test(value)
}

function isResolvedLike(value: string): boolean {
  return /^(closed|completed|resolved|independently confirmed)\b/i.test(value.trim())
}

export function useDemoData() {
  const value = useContext(DemoDataContext)
  if (!value) throw new Error('useDemoData must be used within DemoDataProvider')
  return value
}
