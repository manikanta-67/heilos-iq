import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'

export type ContinuityNodeType = 'Customer' | 'Case' | 'Owner' | 'Commitment' | 'Attempt' | 'Evidence'
export type ContinuityColumn = 0 | 1 | 2 | 3 | 4 | 5

export type ContinuityGraphNode = {
  id: string
  type: ContinuityNodeType
  label: string
  detail: string
  source: string
  status: string
  destination: string
  column: ContinuityColumn
  x: number
  y: number
}

export type ContinuityGraphEdge = {
  id: string
  from: string
  to: string
  relationship: string
}

export type ContinuityGraphModel = {
  nodes: ContinuityGraphNode[]
  edges: ContinuityGraphEdge[]
  width: number
  height: number
  omittedCases: number
  omittedCommitments: number
  omittedEvidence: number
  omittedAttempts: number
  orphanedCases: number
  orphanedCommitments: number
  duplicateCaseIds: number
  duplicateAttemptIds: number
  missingCaseIds: number
  missingAttemptIds: number
  duplicateCustomerNames: number
}

const GRAPH_WIDTH = 1_500
const GRAPH_ROW_GAP = 100
const GRAPH_TOP = 58
const NODE_WIDTH = 190
const COLUMN_CENTRES = [110, 365, 620, 875, 1_130, 1_385] as const
const DEFAULT_GROUP_LIMIT = 36

function key(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function caseNodeId(caseId: string): string {
  return `case:${encodeURIComponent(caseId)}`
}

function attemptNodeId(caseId: string, attemptId: string): string {
  return `attempt:${encodeURIComponent(JSON.stringify([caseId, attemptId]))}`
}


function getProofLevelLabel(level: RecordRow['proofLevel']): string {
  return level === undefined ? 'not explicitly recorded' : String(level)
}

function addEdge(edges: ContinuityGraphEdge[], from: string, to: string, relationship: string): void {
  if (!from || !to || from === to) return
  const id = `${from}\u0000${to}\u0000${relationship}`
  if (!edges.some((edge) => edge.id === id)) edges.push({ id, from, to, relationship })
}

/**
 * Build a relationship graph exclusively from persisted customer, case,
 * commitment, attempt and evidence fields. No synthetic conversation or inferred
 * case-to-promise edges are introduced.
 */
export function buildContinuityGraph(
  customers: CustomerRecord[],
  records: RecordRow[],
  commitments: CommitmentRecord[],
  options: { customerName?: string; maxPerGroup?: number } = {},
): ContinuityGraphModel {
  const selectedCustomer = options.customerName?.trim() ?? ''
  const selectedKey = selectedCustomer ? key(selectedCustomer) : null
  const maxPerGroup = Number.isInteger(options.maxPerGroup) && (options.maxPerGroup ?? 0) > 0
    ? Math.min(200, options.maxPerGroup as number)
    : DEFAULT_GROUP_LIMIT

  const recordsInScope = records.filter((record) => !selectedKey || key(record.customer) === selectedKey)
  const commitmentsInScope = commitments.filter((item) => !selectedKey || key(item.customer) === selectedKey)
  // Graph identities are workspace-wide. Filtering to one customer must never
  // hide a duplicate that makes the underlying source ID ambiguous elsewhere.
  const caseIdCounts = new Map<string, number>()
  for (const record of records) {
    const identity = key(record.id)
    if (!identity) continue
    caseIdCounts.set(identity, (caseIdCounts.get(identity) ?? 0) + 1)
  }
  const duplicateCaseIds = [...caseIdCounts.values()].filter((count) => count > 1).length
  const missingCaseIds = recordsInScope.filter((record) => !key(record.id)).length
  const unambiguousRecords = recordsInScope.filter((record) => {
    const identity = key(record.id)
    return Boolean(identity) && caseIdCounts.get(identity) === 1
  })
  const visibleRecords = unambiguousRecords.slice(0, maxPerGroup)
  const visibleCommitments = commitmentsInScope.slice(0, maxPerGroup)
  const visibleCustomerKeys = new Set([...visibleRecords.map((item) => key(item.customer)), ...visibleCommitments.map((item) => key(item.customer))])
  if (selectedKey) visibleCustomerKeys.add(selectedKey)

  const customerNameCounts = new Map<string, number>()
  for (const customer of customers) {
    const identity = key(customer.name)
    if (!identity) continue
    customerNameCounts.set(identity, (customerNameCounts.get(identity) ?? 0) + 1)
  }
  const duplicateCustomerNames = [...customerNameCounts.values()].filter((count) => count > 1).length
  // Customer names are the only identity available in the demo model. If a name
  // is duplicated, omit the directory node rather than arbitrarily linking cases.
  const customerByKey = new Map(customers.filter((customer) => customerNameCounts.get(key(customer.name)) === 1).map((customer) => [key(customer.name), customer]))
  const nodeData: Omit<ContinuityGraphNode, 'x' | 'y'>[] = []
  const edges: ContinuityGraphEdge[] = []
  const customerIds = new Map<string, string>()
  const caseIds = new Map<string, string>()
  const ownerIds = new Map<string, string>()
  const ownerCaseCounts = new Map<string, number>()
  for (const record of visibleRecords) {
    const ownerKey = key(record.owner.trim() || 'Unassigned')
    ownerCaseCounts.set(ownerKey, (ownerCaseCounts.get(ownerKey) ?? 0) + 1)
  }

  for (const customerKey of [...visibleCustomerKeys].sort()) {
    const customer = customerByKey.get(customerKey)
    if (!customer) continue
    const id = `customer:${encodeURIComponent(customerKey)}`
    customerIds.set(customerKey, id)
    nodeData.push({
      id, type: 'Customer', label: customer.name,
      detail: `${customer.tier} account · ${customer.health} · owner ${customer.owner}`,
      source: 'Customer directory', status: customer.health, destination: 'Customers', column: 0,
    })
  }

  for (const record of visibleRecords) {
    const customerId = customerIds.get(key(record.customer))
    const id = caseNodeId(record.id)
    caseIds.set(record.id, id)
    nodeData.push({
      id, type: 'Case', label: `${record.id} · ${record.title}`,
      detail: `${record.customer} · ${record.detail}${customerId ? '' : ' · Customer directory entry missing'}`,
      source: 'Shared case records', status: record.status, destination: 'Support inbox', column: 1,
    })
    if (customerId) addEdge(edges, customerId, id, 'has case')

    const ownerName = record.owner.trim() || 'Unassigned'
    const ownerKey = key(ownerName)
    let ownerId = ownerIds.get(ownerKey)
    if (!ownerId) {
      ownerId = `owner:${ownerKey}`
      ownerIds.set(ownerKey, ownerId)
      nodeData.push({
        id: ownerId, type: 'Owner', label: ownerName,
        detail: `${ownerCaseCounts.get(ownerKey) ?? 0} case records assigned in this graph scope`,
        source: 'Case assignment', status: ownerName === 'Unassigned' ? 'Unassigned' : 'Assigned',
        destination: 'Support inbox', column: 2,
      })
    }
    addEdge(edges, id, ownerId, 'assigned to')
  }

  const commitmentIdentityCounts = new Map<string, number>()
  for (const commitment of visibleCommitments) {
    const customerId = customerIds.get(key(commitment.customer))
    const identity = JSON.stringify([key(commitment.customer), key(commitment.promise), key(commitment.owner), key(commitment.dueAt ?? commitment.due)])
    const occurrence = (commitmentIdentityCounts.get(identity) ?? 0) + 1
    commitmentIdentityCounts.set(identity, occurrence)
    const id = `commitment:${encodeURIComponent(identity)}:${occurrence}`
    nodeData.push({
      id, type: 'Commitment', label: commitment.promise,
      detail: `${commitment.customer} · ${commitment.owner} · due ${commitment.due}${customerId ? '' : ' · Customer directory entry missing'}`,
      source: 'Promise ledger', status: commitment.status, destination: 'Promise ledger', column: 3,
    })
    if (customerId) addEdge(edges, customerId, id, 'has commitment')
  }

  // Attempt IDs are also required to be unique across the workspace. Counting
  // only per case would let a customer filter conceal a duplicate ID elsewhere.
  const attemptIdentityCounts = new Map<string, number>()
  for (const record of records) {
    for (const attempt of record.attempts ?? []) {
      const identity = key(attempt.id)
      if (!identity) continue
      attemptIdentityCounts.set(identity, (attemptIdentityCounts.get(identity) ?? 0) + 1)
    }
  }
  const duplicateAttemptIds = [...attemptIdentityCounts.values()].filter((count) => count > 1).length
  const missingAttemptIds = recordsInScope.reduce((total, record) =>
    total + (record.attempts ?? []).filter((attempt) => !key(attempt.id)).length, 0)
  const attemptNodes = visibleRecords.flatMap((record) => (record.attempts ?? [])
    .filter((attempt) => {
      const identity = key(attempt.id)
      return Boolean(identity) && attemptIdentityCounts.get(identity) === 1
    })
    .map((attempt) => ({ record, attempt })))
  const visibleAttempts = attemptNodes.slice(0, maxPerGroup)
  for (const { record, attempt } of visibleAttempts) {
    const caseId = caseIds.get(record.id)
    if (!caseId) continue
    const id = attemptNodeId(record.id, attempt.id)
    nodeData.push({
      id, type: 'Attempt', label: attempt.action,
      detail: `${record.id} · ${attempt.actor} · ${attempt.detail}`,
      source: 'Structured troubleshooting attempt', status: attempt.outcome,
      destination: 'Support inbox', column: 4,
    })
    addEdge(edges, caseId, id, 'has attempt')
  }

  let evidenceCount = 0
  for (const record of visibleRecords) {
    const caseId = caseIds.get(record.id)
    if (!caseId) continue
    for (const [index, source] of (record.sources ?? []).entries()) {
      if (evidenceCount >= maxPerGroup) break
      const id = `evidence:case:${encodeURIComponent(JSON.stringify([record.id, index]))}`
      nodeData.push({
        id, type: 'Evidence', label: source,
        detail: `${record.id} · ${record.customer} · proof level ${getProofLevelLabel(record.proofLevel)}`,
        source: 'Case evidence references', status: record.status,
        destination: 'Resolution intelligence', column: 5,
      })
      addEdge(edges, caseId, id, 'supported by')
      evidenceCount += 1
    }
    if (evidenceCount >= maxPerGroup) break
  }
  for (const { record, attempt } of visibleAttempts) {
    const attemptId = attemptNodeId(record.id, attempt.id)
    for (const [index, source] of (attempt.evidenceRefs ?? []).entries()) {
      if (evidenceCount >= maxPerGroup) break
      const id = `evidence:attempt:${encodeURIComponent(JSON.stringify([record.id, attempt.id, index]))}`
      nodeData.push({
        id, type: 'Evidence', label: source,
        detail: `${record.id} · attempt ${attempt.id} · ${record.customer}`,
        source: 'Attempt evidence references', status: attempt.outcome,
        destination: 'Resolution intelligence', column: 5,
      })
      addEdge(edges, attemptId, id, 'produced evidence')
      evidenceCount += 1
    }
    if (evidenceCount >= maxPerGroup) break
  }

  const countsByColumn = new Map<number, number>()
  const positionedNodes = nodeData.map((node) => {
    const row = countsByColumn.get(node.column) ?? 0
    countsByColumn.set(node.column, row + 1)
    return { ...node, x: COLUMN_CENTRES[node.column], y: GRAPH_TOP + row * GRAPH_ROW_GAP }
  })
  const maxRows = Math.max(0, ...countsByColumn.values())
  const height = Math.max(340, GRAPH_TOP * 2 + Math.max(0, maxRows - 1) * GRAPH_ROW_GAP + 70)

  return {
    nodes: positionedNodes,
    edges,
    width: GRAPH_WIDTH,
    height,
    omittedCases: Math.max(0, recordsInScope.length - visibleRecords.length),
    omittedCommitments: Math.max(0, commitmentsInScope.length - visibleCommitments.length),
    omittedEvidence: Math.max(0, unambiguousRecords.reduce((sum, record) => sum + (record.sources?.length ?? 0) + (record.attempts ?? []).reduce((total, attempt) => total + (attempt.evidenceRefs?.length ?? 0), 0), 0) - evidenceCount),
    omittedAttempts: Math.max(0, unambiguousRecords.reduce((sum, record) => sum + (record.attempts?.length ?? 0), 0) - visibleAttempts.length),
    orphanedCases: visibleRecords.filter((record) => !customerIds.has(key(record.customer))).length,
    orphanedCommitments: visibleCommitments.filter((item) => !customerIds.has(key(item.customer))).length,
    duplicateCaseIds,
    duplicateAttemptIds,
    missingCaseIds,
    missingAttemptIds,
    duplicateCustomerNames,
  }
}

export function continuityNodeMatchesFilter(type: ContinuityNodeType, filter: string): boolean {
  if (filter === 'All records') return true
  if (filter === 'Cases') return type === 'Customer' || type === 'Case' || type === 'Owner' || type === 'Attempt'
  if (filter === 'Promises') return type === 'Customer' || type === 'Commitment'
  if (filter === 'Evidence') return type === 'Case' || type === 'Evidence' || type === 'Attempt'
  if (filter === 'Attempts') return type === 'Customer' || type === 'Case' || type === 'Attempt'
  if (filter === 'Customers') return type === 'Customer' || type === 'Case' || type === 'Commitment'
  if (filter === 'Owners') return type === 'Case' || type === 'Owner'
  return false
}
