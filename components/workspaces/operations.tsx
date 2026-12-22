'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { type RecordRow, type ConflictReviewOutcome } from '@/lib/demo-data'
import { downloadCsv } from '@/lib/csv'
import { deriveCommitmentDistribution, deriveResolutionProofDistribution, deriveWorkspaceMetrics, getCommitmentBandKey, getRecordProofLevel, getResolutionProofStatus, isActiveConflictRecord } from '@/lib/metrics'
import { formatCommitmentDue, getCommitmentDisplayStatus, getCommitmentDueTimestamp, getCommitmentTiming, getCommitmentTone } from '@/lib/commitment-logic'
import { getCommitmentApprovalState, isCommitmentApprovalPending } from '@/lib/commitment-approval'
import { applyResolutionProofTransition } from '@/lib/case-workflow'

import type { WorkspaceCommand } from '@/components/command-palette'

import { buildContinuityGraph, continuityNodeMatchesFilter, type ContinuityGraphNode } from '@/lib/continuity-graph'

import { useDemoData } from '@/components/demo-data-provider'
import { Activity, AlertTriangle, BookOpenCheck, Check, CheckCircle2, ChevronRight, Clock3, Download, FileCheck2, Plus, Search, ShieldCheck, UsersRound } from 'lucide-react'

import { SectionTitle, Status, MetricStrip, Timeline, Panel, CommitmentTable } from './shared'

export function GraphWorkspace({ onNavigate }: { onNavigate: (module: string) => void }) {
  const { customers, records, commitments } = useDemoData()
  const [selected, setSelected] = useState('')
  const [graphFilter, setGraphFilter] = useState('All records')
  const [graphSearch, setGraphSearch] = useState('')
  const [customerScope, setCustomerScope] = useState('')
  const [zoom, setZoom] = useState(1)
  const graph = useMemo(() => buildContinuityGraph(customers, records, commitments, {
    ...(customerScope ? { customerName: customerScope } : {}),
  }), [customers, records, commitments, customerScope])
  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes])
  const visibleIds = useMemo(() => {
    const eligible = graph.nodes.filter((node) => continuityNodeMatchesFilter(node.type, graphFilter))
    const query = graphSearch.trim().toLocaleLowerCase()
    if (!query) return new Set(eligible.map((node) => node.id))

    const matched = new Set(eligible.filter((node) => `${node.label} ${node.type} ${node.detail} ${node.status}`.toLocaleLowerCase().includes(query)).map((node) => node.id))
    const visible = new Set(matched)
    // Keep one-hop, real relationships around a search result so the graph
    // does not isolate the matching record from its customer or evidence.
    for (const edge of graph.edges) {
      if (matched.has(edge.from) && nodeById.has(edge.to) && continuityNodeMatchesFilter(nodeById.get(edge.to)!.type, graphFilter)) visible.add(edge.to)
      if (matched.has(edge.to) && nodeById.has(edge.from) && continuityNodeMatchesFilter(nodeById.get(edge.from)!.type, graphFilter)) visible.add(edge.from)
    }
    return visible
  }, [graph.nodes, graph.edges, graphSearch, graphFilter, nodeById])
  const visibleNodes = useMemo(() => graph.nodes.filter((node) => visibleIds.has(node.id)), [graph.nodes, visibleIds])
  const selectedNode = visibleNodes.find((node) => node.id === selected) ?? visibleNodes[0] ?? null
  const selectedRelationships = selectedNode
    ? graph.edges.filter((edge) => (edge.from === selectedNode.id || edge.to === selectedNode.id) && visibleIds.has(edge.from) && visibleIds.has(edge.to)).map((edge) => ({
      relationship: edge.relationship,
      related: nodeById.get(edge.from === selectedNode.id ? edge.to : edge.from),
    })).filter((item): item is { relationship: string; related: ContinuityGraphNode } => Boolean(item.related))
    : []
  const caseCount = customerScope ? records.filter((record) => record.customer === customerScope).length : records.length
  const commitmentCount = customerScope ? commitments.filter((item) => item.customer === customerScope).length : commitments.length
  const typeOptions = ['All records', 'Customers', 'Cases', 'Promises', 'Attempts', 'Evidence', 'Owners']

  useEffect(() => {
    if (selectedNode && selectedNode.id !== selected) setSelected(selectedNode.id)
  }, [selected, selectedNode])

  const iconFor = (type: ContinuityGraphNode['type']) => {
    if (type === 'Customer') return <UsersRound size={16} />
    if (type === 'Case') return <Activity size={16} />
    if (type === 'Owner') return <UsersRound size={16} />
    if (type === 'Commitment') return <BookOpenCheck size={16} />
    if (type === 'Attempt') return <Clock3 size={16} />
    return <FileCheck2 size={16} />
  }

  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Customer profiles', value: String(customerScope ? 1 : customers.length), change: customerScope || 'Shared customer directory', icon: UsersRound, tone: 'sage' },
      { label: 'Case records', value: String(caseCount), change: customerScope || 'All customers', icon: Activity, tone: 'brass' },
      { label: 'Commitments', value: String(commitmentCount), change: 'Promise ledger records', icon: BookOpenCheck, tone: 'copper' },
    ]} />
    <div className="graph-layout">
      <section className="workspace-card graph-card">
        <SectionTitle title="Customer continuity graph" hint="Relationships are built from customer, case, assignment, troubleshooting-attempt, promise and evidence records currently saved in this workspace." />
        <div className="graph-filters">
          <label className="graph-search"><Search size={13} /><input value={graphSearch} onChange={(event) => setGraphSearch(event.target.value)} aria-label="Search graph nodes" placeholder="Search a customer, case, owner or evidence" /></label>
          <label className="graph-scope-label"><span>Customer</span><select aria-label="Filter graph by customer" value={customerScope} onChange={(event) => { setCustomerScope(event.target.value); setSelected('') }}><option value="">All customers</option>{customers.map((customer) => <option value={customer.name} key={customer.name}>{customer.name}</option>)}</select></label>
          {typeOptions.map((item) => <button key={item} className={graphFilter === item ? 'selected' : ''} aria-pressed={graphFilter === item} type="button" onClick={() => setGraphFilter(item)}>{item}</button>)}
          <span className="graph-zoom-control">Zoom {Math.round(zoom * 100)}% <button type="button" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(.65, Number((value - .1).toFixed(2))))}>−</button><button type="button" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(1.35, Number((value + .1).toFixed(2))))}>+</button><button type="button" aria-label="Reset zoom" onClick={() => setZoom(1)}>Reset</button></span>
        </div>
        <div className="graph-canvas" role="region" aria-label="Scrollable continuity graph. Select a record to inspect its linked relationships.">
          <div className="graph-canvas-inner" style={{ width: graph.width, height: graph.height, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
            <svg className="graph-edge-layer" width={graph.width} height={graph.height} viewBox={`0 0 ${graph.width} ${graph.height}`} aria-label="Record relationships">
              <defs><marker id="continuity-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="var(--muted-ink)" strokeWidth="1" /></marker></defs>
              {graph.edges.filter((edge) => visibleIds.has(edge.from) && visibleIds.has(edge.to)).map((edge) => {
                const from = nodeById.get(edge.from)
                const to = nodeById.get(edge.to)
                if (!from || !to) return null
                const startX = from.x + 95
                const endX = to.x - 95
                const bend = Math.max(35, (endX - startX) * .42)
                return <path key={edge.id} className={`continuity-edge ${edge.relationship.replaceAll(' ', '-')}`} d={`M ${startX} ${from.y} C ${startX + bend} ${from.y}, ${endX - bend} ${to.y}, ${endX} ${to.y}`} markerEnd="url(#continuity-arrow)"><title>{edge.relationship}</title></path>
              })}
            </svg>
            {visibleNodes.map((node) => <button
              key={node.id}
              type="button"
              onClick={() => setSelected(node.id)}
              className={`graph-node graph-node-${node.type.toLowerCase()} ${selectedNode?.id === node.id ? 'selected' : ''}`}
              style={{ left: node.x - 95, top: node.y - 35 }}
              aria-pressed={selectedNode?.id === node.id}
              aria-label={`${node.type}: ${node.label}. ${node.status}.`}
            ><span>{iconFor(node.type)}</span><strong>{node.label}</strong><small>{node.type} · {node.status}</small></button>)}
          </div>
          {visibleNodes.length === 0 && <div className="graph-empty-state"><Search size={19} /><strong>No matching relationships</strong><span>Try another search or change the record filter.</span></div>}
        </div>
        <div className="graph-legend">
          <span><i className="customer" />Customer</span><span><i className="case" />Case</span><span><i className="owner" />Assigned owner</span><span><i className="promise" />Commitment</span><span><i className="attempt" />Troubleshooting attempt</span><span><i className="evidence" />Evidence source</span>
          <span className="graph-edge-count">{visibleNodes.length} visible nodes · {graph.edges.filter((edge) => visibleIds.has(edge.from) && visibleIds.has(edge.to)).length} visible relationships</span>
        </div>
        {(graph.omittedCases + graph.omittedCommitments + graph.omittedAttempts + graph.omittedEvidence) > 0 && <p className="workspace-note">Large workspace: this graph view is capped to a readable slice. Omitted from this view: {graph.omittedCases} cases, {graph.omittedCommitments} commitments, {graph.omittedAttempts} troubleshooting attempts and {graph.omittedEvidence} evidence references. Choose a customer to narrow the graph.</p>}
        {(graph.orphanedCases + graph.orphanedCommitments + graph.duplicateCaseIds + graph.duplicateAttemptIds + graph.missingCaseIds + graph.missingAttemptIds + graph.duplicateCustomerNames) > 0 && <p className="workspace-note graph-integrity-warning" role="status">Data integrity warning: {graph.orphanedCases} visible case(s) and {graph.orphanedCommitments} visible commitment(s) have no matching customer directory node. {graph.duplicateCustomerNames} duplicate customer-name group(s), {graph.duplicateCaseIds} duplicate case-ID group(s) and {graph.duplicateAttemptIds} duplicate attempt-ID group(s) were excluded because their identity is ambiguous. {graph.missingCaseIds} case(s) and {graph.missingAttemptIds} troubleshooting attempt(s) are missing a stable ID and cannot be represented safely. No missing relationships were inferred.</p>}
      </section>
      <aside className="workspace-card graph-inspector">
        <SectionTitle title="Record inspector" hint="Select a node to inspect its saved source and relationships" />
        {selectedNode ? <>
          <span className="eyebrow-small">{selectedNode.type.toUpperCase()}</span>
          <h3>{selectedNode.label}</h3>
          <p>{selectedNode.detail}</p>
          <div className="inspector-meta"><span>Entity type</span><strong>{selectedNode.type}</strong><span>Source</span><strong>{selectedNode.source}</strong><span>Stored status</span><strong>{selectedNode.status}</strong><span>Relationship count</span><strong>{selectedRelationships.length}</strong></div>
          <div className="graph-related-list"><strong>Connected records</strong>{selectedRelationships.length ? selectedRelationships.map((item) => <button key={`${item.relationship}-${item.related.id}`} type="button" onClick={() => setSelected(item.related.id)}><span>{item.relationship}</span><b>{item.related.label}</b><small>{item.related.type}</small></button>) : <p>No linked records are present in the current data.</p>}</div>
          <button className="workspace-primary" type="button" onClick={() => onNavigate(selectedNode.destination)}>Open related module<ChevronRight size={14} /></button>
        </> : <div className="graph-inspector-empty"><strong>No record selected</strong><p>The graph is empty or no records match the current filters.</p></div>}
      </aside>
    </div>
    <p className="workspace-note">The graph uses saved customer, case, assignment, troubleshooting-attempt, commitment and evidence references only. The current data model does not store a separate durable conversation entity, so no conversation nodes or unverified case-to-promise links are invented. Scroll horizontally on smaller screens.</p>
  </div>
}
export function PromiseWorkspace({ onCreate, command, onCommandHandled }: { onCreate: () => void; command?: WorkspaceCommand | null | undefined; onCommandHandled?: (() => void) | undefined }) {
  const [filter, setFilter] = useState('All commitments')
  const { customers, records, commitments } = useDemoData()
  const initialSearch = command?.kind === 'commitment' ? `${command.promise} ${command.customer}` : ''
  useEffect(() => { if (command?.kind === 'commitment') onCommandHandled?.() }, [command, onCommandHandled])
  const metrics = deriveWorkspaceMetrics(customers, records, commitments)
  const distribution = deriveCommitmentDistribution(commitments)
  const completed = commitments.filter((item) => getCommitmentBandKey(item) === 'completed').length
  const awaitingApproval = commitments.filter(isCommitmentApprovalPending).length
  const breakdown = distribution.map((item) => ({
    label: item.label,
    count: item.count,
    tone: item.key === 'overdue' || item.key === 'invalid-deadline' ? 'copper'
      : item.key === 'awaiting-approval' ? 'brass'
        : item.key === 'completed' || item.key === 'active' ? 'sage' : 'neutral',
  }))
  const exportRows = commitments.filter((item) => filter === 'All commitments'
    || (filter === 'Awaiting approval' && getCommitmentBandKey(item) === 'awaiting-approval')
    || (filter === 'Overdue' && getCommitmentBandKey(item) === 'overdue')
    || (filter === 'Due soon' && getCommitmentBandKey(item) === 'active' && getCommitmentTiming(item) === 'due-soon')
    || (filter === 'On track' && getCommitmentBandKey(item) === 'active' && getCommitmentTiming(item) === 'on-track')
    || (filter === 'Unscheduled' && ['missing-deadline', 'invalid-deadline'].includes(getCommitmentBandKey(item)))
    || (filter === 'Completed' && getCommitmentBandKey(item) === 'completed')
    || (filter === 'Cancelled' && getCommitmentBandKey(item) === 'cancelled'))
  const total = Math.max(1, commitments.length)
  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Open commitments', value: String(metrics.openCommitments), change: 'Approved promises in execution' , icon: BookOpenCheck, tone: 'brass' },
      { label: 'Awaiting approval', value: String(awaitingApproval), change: 'Suggestions not yet active', icon: ShieldCheck, tone: 'brass' },
      { label: 'Overdue', value: String(metrics.overdueCommitments), change: 'Approved promises needing action', icon: AlertTriangle, tone: 'copper' },
      { label: 'Completed', value: String(completed), change: `${Math.round(completed / total * 100)}% of sample ledger`, icon: CheckCircle2, tone: 'sage' },
    ]} />
    <div className="workspace-columns overview-columns">
      <Panel title="Commitment status" hint={`${commitments.length} shared sample commitments · mutually exclusive categories`}>
        <div className="status-breakdown">{breakdown.map((item) => <div className="status-breakdown-row" key={item.label}><div><span>{item.label}</span><strong>{item.count}</strong></div><div className="progress-track"><i className={item.tone} style={{ width: `${item.count / total * 100}%` }} /></div></div>)}</div>
        <p className="workspace-note">Each promise appears in exactly one category. Suggested promises remain outside active and overdue work until a reviewer approves them.</p>
      </Panel>
      <Panel title="Upcoming deadlines" hint="Approved commitments with active or overdue execution status">
        <Timeline entries={commitments.filter((item) => ['active', 'overdue'].includes(getCommitmentBandKey(item))).sort((a, b) => (getCommitmentDueTimestamp(a) ?? Number.POSITIVE_INFINITY) - (getCommitmentDueTimestamp(b) ?? Number.POSITIVE_INFINITY)).slice(0, 4).map((item) => ({
          time: formatCommitmentDue(item),
          title: item.promise,
          detail: `${item.customer} · ${item.owner} · ${getCommitmentDisplayStatus(item)}`,
          tone: getCommitmentTone(item),
        }))} />
        {metrics.openCommitments === 0 && <p className="workspace-note">No approved commitments are currently due. Candidate promises still need human review.</p>}
      </Panel>
    </div>
    <Panel title="Commitment ledger" hint="Review candidate promises before they become active; edit approved commitments and track deadlines">
      <div className="ledger-filter-row"><div className="segmented-filter">{['All commitments', 'Awaiting approval', 'Overdue', 'Due soon', 'On track', 'Unscheduled', 'Completed', 'Cancelled'].map((item) => <button key={item} className={filter === item ? 'selected' : ''} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}</div><div className="ledger-actions"><button className="workspace-secondary" type="button" onClick={() => downloadCsv('heilos-iq-commitments-demo.csv', ['Commitment', 'Customer', 'Owner', 'Due', 'Status', 'Approval'], exportRows.map((item) => [item.promise, item.customer, item.owner, formatCommitmentDue(item), getCommitmentDisplayStatus(item), getCommitmentApprovalState(item)]))}><Download size={14} /> Export CSV</button><button className="workspace-primary" type="button" onClick={onCreate}><Plus size={14} /> Add commitment</button></div></div>
      <CommitmentTable filter={filter} initialSearch={initialSearch} />
    </Panel>
    <Panel title="Commitment activity" hint="Approval decisions are recorded separately from ordinary edits">
      <div className="workspace-columns"><div className="review-queue-item"><ShieldCheck size={15} /><div><strong>{awaitingApproval} promises awaiting a human decision</strong><small>New candidates cannot become active until reviewed.</small></div><Status tone={awaitingApproval ? 'brass' : 'sage'}>{awaitingApproval ? 'Review queue' : 'Clear'}</Status></div><div className="review-queue-item"><Clock3 size={15} /><div><strong>{metrics.overdueCommitments} approved commitments overdue</strong><small>Deadlines are evaluated only after approval.</small></div><Status tone={metrics.overdueCommitments ? 'copper' : 'sage'}>{metrics.overdueCommitments ? 'Action needed' : 'Clear'}</Status></div></div>
    </Panel>
  </div>
}

export function ResolutionWorkspace() {
  const { records, updateRecord, recordActivity } = useDemoData()
  const [verifyTargetId, setVerifyTargetId] = useState<string | null>(null)
  const [verifier, setVerifier] = useState('')
  const [verificationEvidence, setVerificationEvidence] = useState('')
  const [verificationError, setVerificationError] = useState('')
  const proofDistribution = deriveResolutionProofDistribution(records)
  const proofCounts = Object.fromEntries(proofDistribution.map((band) => [band.key, band.count])) as Record<'suggested' | 'attempted' | 'failed' | 'unverified' | 'verified', number>
  const proofSteps = [
    { level: 0, key: 'suggested', title: 'Suggested', detail: 'A candidate resolution exists; no action has been recorded.', tone: 'neutral' },
    { level: 1, key: 'attempted', title: 'Attempted', detail: 'A troubleshooting or resolution action has been recorded.', tone: 'brass' },
    { level: 2, key: 'failed', title: 'Failed', detail: 'The recorded attempt did not resolve the issue.', tone: 'copper' },
    { level: 3, key: 'unverified', title: 'Unverified', detail: 'An outcome is claimed or evidence exists, but independent verification is outstanding.', tone: 'brass' },
    { level: 4, key: 'verified', title: 'Verified', detail: 'An authorised human confirmed the outcome against supporting evidence.', tone: 'sage' },
  ] as const
  const evidenceRows = records.filter((record) => getRecordProofLevel(record) >= 2 || Boolean(record.sources?.length))
  function beginVerification(record: RecordRow) {
    setVerifyTargetId(record.id)
    setVerifier('')
    setVerificationEvidence('')
    setVerificationError('')
  }
  function confirmVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const record = records.find((item) => item.id === verifyTargetId)
    if (!record) {
      setVerificationError('The selected case is no longer available. Refresh the evidence register.')
      return
    }
    const confirmer = verifier.trim()
    const evidence = verificationEvidence.trim()
    if (!confirmer || !evidence) {
      setVerificationError('A named human confirmer and one attached evidence reference are required.')
      return
    }
    const confirmedAt = new Date().toISOString()
    const transition = applyResolutionProofTransition(record, 'verified', {
      evidenceReferences: [evidence], confirmedBy: confirmer, confirmedAt,
    })
    if (!transition.ok) {
      setVerificationError(transition.reason)
      return
    }
    const saved = updateRecord(record.id, { ...transition.changes, sources: [...new Set([...(record.sources ?? []), evidence])] })
    if (!saved) {
      setVerificationError('The verification packet did not pass record validation. No verified state was saved.')
      return
    }
    recordActivity('Resolution independently verified', 'Case', record.id, `Human confirmer ${confirmer} verified the outcome using source “${evidence}” at ${confirmedAt}.`, 'success')
    setVerifyTargetId(null)
    setVerificationError('')
  }
  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Verified outcomes', value: String(proofCounts.verified), change: 'Evidence-backed confirmation', icon: CheckCircle2, tone: 'sage' },
      { label: 'Unverified outcomes', value: String(proofCounts.unverified), change: 'Needs evidence review', icon: FileCheck2, tone: 'brass' },
      { label: 'Failed attempts', value: String(proofCounts.failed), change: 'Requires another action', icon: AlertTriangle, tone: 'copper' },
    ]} />
    <Panel title="Resolution proof ladder" hint="The level is determined by recorded evidence, not by an AI response">
      <p className="workspace-note">A model output or case closure cannot promote a record to Verified. Verification requires supporting evidence and an identified human confirmer. This browser demonstration does not enforce server-side reviewer roles.</p>
      <div className="proof-ladder">{proofSteps.map((item) => <article key={item.key} className={`proof-step ${item.tone}`}><span className="proof-step-number">{item.level}</span><div><strong>{item.title}</strong><p>{item.detail}</p></div><b>{proofCounts[item.key]} {proofCounts[item.key] === 1 ? 'record' : 'records'}</b></article>)}</div>
      <div className="proof-ladder-legend"><span>{records.length} shared sample case records</span><span>Mutually exclusive workflow states</span></div>
    </Panel>
    <div className="workspace-columns">
      <Panel title="Verification history" hint="Recent outcome records from the shared dataset">
        <Timeline entries={records.filter((record) => isProofEvent(record)).slice(0, 5).map((record) => ({
          time: record.date,
          title: `${record.title} · ${getResolutionProofStatus(record)}`,
          detail: `${record.customer} · ${record.status} · owner ${record.owner}`,
          tone: record.tone,
        }))} />
      </Panel>
      <Panel title="Evidence register" hint={`${evidenceRows.length} sample records include supporting source references`}>
        {evidenceRows.length ? evidenceRows.map((record) => <div className="evidence-row evidence-row-extended" key={record.id}><div className="evidence-icon"><FileCheck2 size={16} /></div><div className="evidence-row-content"><strong>{record.title}</strong><small>{record.customer} · {record.sources?.join(' · ') || 'Source reference not supplied'}</small><small>{record.id} · {record.owner} · proof level {getRecordProofLevel(record)}</small>{getResolutionProofStatus(record) === 'verified' && <small>Confirmed by {record.proofConfirmedBy} · {record.proofConfirmedAt ? new Date(record.proofConfirmedAt).toLocaleString() : 'confirmation time unavailable'}</small>}{getResolutionProofStatus(record) === 'unverified' && (record.sources?.length ?? 0) > 0 && <button type="button" className="workspace-link" onClick={() => beginVerification(record)}>Review evidence and verify <CheckCircle2 size={13} /></button>}{verifyTargetId === record.id && <form className="verification-form" onSubmit={confirmVerification}><label>Human confirmer<input value={verifier} onChange={(event) => setVerifier(event.target.value)} maxLength={120} placeholder="Enter the reviewing person's name" required /></label><label>Evidence source<select value={verificationEvidence} onChange={(event) => setVerificationEvidence(event.target.value)} required><option value="">Select a supporting source</option>{(record.sources ?? []).filter((source) => source.trim()).map((source) => <option key={source} value={source}>{source}</option>)}</select></label>{verificationError && <p className="workspace-form-error" role="alert">{verificationError}</p>}<div><button type="button" className="workspace-secondary" onClick={() => setVerifyTargetId(null)}>Cancel</button><button type="submit" className="workspace-primary">Confirm outcome</button></div><small>Local demonstration only. This records a human confirmation claim in this browser; production reviewer permissions are not configured.</small></form>}</div><Status tone={getResolutionProofStatus(record) === 'verified' ? 'sage' : 'brass'}>{getResolutionProofStatus(record) === 'verified' ? 'Verified' : 'Reviewable'}</Status></div>) : <p className="workspace-note">No evidence references are attached to the current sample records.</p>}
        <button className="workspace-link" type="button" onClick={() => downloadCsv('heilos-iq-evidence-register-demo.csv', ['Case ID', 'Title', 'Customer', 'Owner', 'Proof level', 'Sources'], evidenceRows.map((record) => [record.id, record.title, record.customer, record.owner, getRecordProofLevel(record), record.sources?.join('; ') ?? '']))}>Export evidence register <Download size={13} /></button>
      </Panel>
    </div>
    <Panel title="Proof-level distribution" hint="A view of the current sample records, not a production performance claim">
      <div className="proof-distribution-bars">{proofSteps.map((item) => { const band = proofDistribution.find((entry) => entry.key === item.key); return <div className="proof-distribution-row" key={item.key}><span>{item.title}</span><div><i className={item.tone} style={{ width: `${band?.percentage ?? 0}%` }} /></div><strong>{band?.percentage ?? 0}%</strong></div> })}</div>
    </Panel>
  </div>
}

function isProofEvent(record: RecordRow) {
  return getRecordProofLevel(record) > 0 || Boolean(record.sources?.length)
}

export function ContradictionWorkspace() {
  const { records: recordData, decideConflictReview } = useDemoData()
  const conflicts = recordData.filter(isActiveConflictRecord)
  const [selectedId, setSelectedId] = useState(conflicts[0]?.id ?? '')
  const active = conflicts.find((item) => item.id === selectedId) ?? conflicts[0] ?? null
  const [reviewer, setReviewer] = useState('')
  const [reviewOutcome, setReviewOutcome] = useState<ConflictReviewOutcome>('superseded')
  const [selectedSourceRef, setSelectedSourceRef] = useState('')
  const [rationale, setRationale] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [reviewNotice, setReviewNotice] = useState('')
  const openConflicts = conflicts.length
  const reviewHistory = recordData.flatMap((record) => (record.conflictReviews ?? []).map((review) => ({ ...review, caseId: record.id, customer: record.customer })))
  const resolvedConflicts = recordData.filter((item) => /resolved after review/i.test(item.status)).length

  useEffect(() => {
    setSelectedSourceRef(active?.sources?.[0] ?? '')
    setReviewOutcome('superseded')
    setReviewer('')
    setRationale('')
    setReviewError('')
    setReviewNotice('')
  }, [active?.id])

  function saveConflictDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!active) return
    const requiresSource = reviewOutcome === 'superseded' || reviewOutcome === 'not-a-conflict'
    const result = decideConflictReview(active.id, reviewOutcome, reviewer, rationale, requiresSource ? selectedSourceRef || undefined : undefined)
    if (!result.ok) {
      setReviewError(result.reason)
      setReviewNotice('')
      return
    }
    setReviewError('')
    setReviewNotice(`Decision recorded: ${result.decision.outcome.replaceAll('-', ' ')}. The original source references remain attached.`)
    setReviewer('')
    setRationale('')
  }

  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Open conflicts', value: String(openConflicts), change: 'Needs a source decision', icon: AlertTriangle, tone: 'copper' },
      { label: 'Resolved in demo', value: String(resolvedConflicts), change: 'Reasoned local review', icon: CheckCircle2, tone: 'sage' },
      { label: 'Recorded decisions', value: String(reviewHistory.length), change: 'Reviewer + rationale retained', icon: FileCheck2, tone: 'brass' },
    ]} />
    <Panel title="Conflict review queue" hint="Compare source references and record a reasoned human decision">
      <div className="conflict-layout">
        <div className="conflict-list">{conflicts.length ? conflicts.map((row) => <button key={row.id} type="button" className={`conflict-item ${active?.id === row.id ? 'active' : ''}`} aria-pressed={active?.id === row.id} onClick={() => setSelectedId(row.id)}><span className="eyebrow-small">{row.id} · {row.date}</span><strong>{row.customer}</strong><p>{row.title}</p><Status tone={row.tone}>{row.status}</Status>{row.conflictReviews?.length ? <small className="conflict-review-count">{row.conflictReviews.length} review decision(s) recorded</small> : null}</button>) : <p className="workspace-note">No active contradiction or review flags remain in the current sample records.</p>}</div>
        {active ? <div className="conflict-detail">
          <span className="eyebrow-small">SOURCE COMPARISON · {active.id}</span>
          <h3>{active.customer}: {active.title}</h3>
          <Status tone={active.tone}>{active.status}</Status>
          <p className="conflict-summary">A mismatch is not automatically a contradiction. Review source scope, effective date and authority. RecallIQ preserves both references and never chooses a canonical fact automatically.</p>
          <div className="source-comparison">
            <article><span>SOURCE REFERENCE A</span><strong>{active.sources?.[0] ?? active.detail}</strong><small>Recorded against {active.id} · {active.owner} · {active.date}</small></article>
            <article><span>SOURCE REFERENCE B</span><strong>{active.sources?.[1] ?? 'No second source reference is attached to this sample record.'}</strong><small>Source authority and effective date require human inspection.</small></article>
          </div>
          {active.conflictReviews?.length ? <div className="conflict-history" aria-label="Prior conflict review decisions"><strong>Review history</strong>{[...active.conflictReviews].reverse().map((review) => <article key={review.id}><span>{review.outcome.replaceAll('-', ' ')}</span><small>{review.reviewer} · {new Date(review.reviewedAt).toLocaleString()}</small><p>{review.rationale}</p>{review.selectedSourceRef && <small>Selected source: {review.selectedSourceRef}</small>}</article>)}</div> : null}
          <form className="conflict-review-form" onSubmit={saveConflictDecision}>
            <div><span className="eyebrow-small">HUMAN REVIEW DECISION</span><strong>What did the source comparison establish?</strong><p>This records a local demo review. It does not change an external policy, carrier or customer record.</p></div>
            <label>Review outcome<select value={reviewOutcome} onChange={(event) => { const nextOutcome = event.target.value as ConflictReviewOutcome; setReviewOutcome(nextOutcome); const needsSource = nextOutcome === 'superseded' || nextOutcome === 'not-a-conflict'; setSelectedSourceRef(needsSource ? (active.sources?.[0] ?? '') : '') }}><option value="superseded">Newer source supersedes an older statement</option><option value="not-a-conflict">Not a true conflict (scope differs)</option><option value="confirmed-conflict">Conflict confirmed — escalate</option><option value="insufficient-evidence">Insufficient evidence — keep open</option></select></label>
            {(reviewOutcome === 'superseded' || reviewOutcome === 'not-a-conflict') && <label>Supporting source<select value={selectedSourceRef} onChange={(event) => setSelectedSourceRef(event.target.value)} required>{(active.sources ?? []).filter((source) => source.trim()).map((source) => <option key={source} value={source}>{source}</option>)}</select></label>}
            <label>Human reviewer<input value={reviewer} onChange={(event) => setReviewer(event.target.value)} maxLength={120} minLength={2} placeholder="Enter reviewer name" required /></label>
            <label>Review rationale<textarea value={rationale} onChange={(event) => setRationale(event.target.value)} rows={3} maxLength={1000} minLength={8} placeholder="Explain the source scope, effective date, authority and why this decision is appropriate…" required /></label>
            {reviewError && <p className="workspace-form-error" role="alert">{reviewError}</p>}
            {reviewNotice && <p className="conflict-review-notice" role="status">{reviewNotice}</p>}
            <div className="conflict-actions"><button className="workspace-primary" type="submit"><Check size={14} /> Record review decision</button></div>
          </form>
          <p className="workspace-note">A confirmed conflict stays in the queue for escalation. Insufficient evidence keeps the case under review. Only a reasoned supersession or scope decision closes the review item.</p>
        </div> : <div className="conflict-detail"><h3>No active conflict selected</h3><p className="workspace-note">Create or update a sample case with a conflict status to review it here.</p></div>}
      </div>
    </Panel>
    <div className="workspace-columns">
      <Panel title="Source review principles" hint="A safe sequence for conflicting information">
        <Timeline entries={[
          { time: '01 · Preserve', title: 'Keep both original statements', detail: 'Retain source references, timestamps, author and source version.' },
          { time: '02 · Compare', title: 'Check effective dates and scope', detail: 'A newer policy may legitimately replace an older statement only when its effective scope supports that conclusion.' },
          { time: '03 · Decide', title: 'Record a human rationale', detail: 'Document whether the fact was superseded, out of scope, genuinely conflicting or still unproven.' },
        ]} />
      </Panel>
      <Panel title="Resolution history" hint="Conflict decisions recorded in this browser demo">
        {reviewHistory.length ? <div className="conflict-history compact">{[...reviewHistory].reverse().slice(0, 5).map((review) => <article key={review.id}><span>{review.caseId} · {review.outcome.replaceAll('-', ' ')}</span><small>{review.customer} · {review.reviewer} · {new Date(review.reviewedAt).toLocaleString()}</small><p>{review.rationale}</p></article>)}</div> : <div className="review-summary"><strong>0</strong><span>review decisions recorded</span><Status tone="neutral">None yet</Status></div>}
        <p className="workspace-note">Reviewer identity is self-entered in this local demo. Production identity and append-only audit must come from authenticated server-side records.</p>
      </Panel>
    </div>
  </div>
}
