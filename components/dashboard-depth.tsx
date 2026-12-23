'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AlertTriangle, ArrowUpRight, BookOpenCheck, CheckCircle2, ChevronRight,
  Clock3, FileCheck2, FileSearch, MessageSquareText, UsersRound,
  Activity, AlarmClock, Database, Gauge, RefreshCw, ShieldAlert,
} from 'lucide-react'
import { useDemoData } from '@/components/demo-data-provider'
import { deriveEvidenceCoverage, deriveOwnerWorkload } from '@/lib/analytics'
import { deriveWorkspaceMetrics, getCustomerCaseCounts, getRecordProofLevel, isActiveConflictRecord, isNeedsReviewRecord, isResolvedStatus } from '@/lib/metrics'
import { formatCommitmentDue, getCommitmentDisplayStatus, getCommitmentDueTimestamp, getCommitmentTiming, getCommitmentTone } from '@/lib/commitment-logic'
import { deriveSlaPortfolio, filterSlaItems, getSlaSeverityLabel, type SlaFilter, type SlaLevel } from '@/lib/sla-engine'
import { deriveWorkspaceHealth, getHealthSeverityLabel, type WorkspaceHealthModule } from '@/lib/workspace-health'
import { OperationalSignalCenter } from '@/components/operational-signal-center'
import { CommitmentDistributionChart } from '@/components/charts/commitment-distribution-chart'

function DashboardPanel({
  title,
  hint,
  action,
  children,
  onAction,
  category = 'All activity',
}: {
  title: string
  hint: string
  action?: string | undefined
  children: ReactNode
  onAction?: (() => void) | undefined
  category?: string
}) {
  return <section className="panel depth-panel" data-category={category}>
    <div className="depth-heading"><div><h2>{title}</h2><p>{hint}</p></div>{action && onAction && <button className="subtle-link" type="button" onClick={onAction}>{action}<ChevronRight size={14} /></button>}</div>
    {children}
  </section>
}

function DashboardStatus({ children, tone = 'sage' }: { children: ReactNode; tone?: string }) {
  return <span className={`status-pill ${tone}`}><i />{children}</span>
}

function toneForStatus(status: string) {
  if (/overdue|conflict|review|dispute|attention/i.test(status)) return 'copper'
  if (/due|progress|evidence|open|awaiting/i.test(status)) return 'brass'
  if (/complete|closed|resolved|confirmed/i.test(status)) return 'sage'
  return 'neutral'
}



const slaLevelClass: Record<SlaLevel, string> = {
  'pending-approval': 'watch', healthy: 'healthy', watch: 'watch', breached: 'breached', escalated: 'escalated',
  critical: 'critical', closed: 'closed', untracked: 'untracked',
}

function LiveSlaPanel({ commitments, onNavigate }: { commitments: ReturnType<typeof useDemoData>['commitments']; onNavigate: (module: string) => void }) {
  const [now, setNow] = useState(() => Date.now())
  const [filter, setFilter] = useState<SlaFilter>('all')
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    refresh()
    const timer = window.setInterval(refresh, 15_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const portfolio = useMemo(() => deriveSlaPortfolio(commitments, now), [commitments, now])
  const visibleItems = useMemo(() => filterSlaItems(portfolio.items, filter).slice(0, 5), [portfolio.items, filter])
  const clockLabel = now ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(now) : 'Starting local clock…'
  const attention = portfolio.breached + portfolio.escalated + portfolio.critical + portfolio.watch

  return <DashboardPanel title="SLA watch & escalation" hint="Deadline intelligence recalculated against the live browser clock" action="Open promise ledger" category="Commitments" onAction={() => onNavigate('Promise ledger')}>
    <div className="sla-live-head">
      <div className="sla-live-indicator"><span className="activity-indicator" /><strong>Live local evaluation</strong><small>Updated {clockLabel} · demonstration policy</small></div>
      <button className="sla-refresh" type="button" onClick={() => setNow(Date.now())}><RefreshCw size={13} /> Refresh</button>
    </div>
    <div className="sla-metric-grid" aria-label="SLA status totals">
      <div className="sla-metric"><span>On track</span><strong>{portfolio.healthy}</strong></div>
      <div className="sla-metric watch"><span>Due soon</span><strong>{portfolio.watch}</strong></div>
      <div className="sla-metric breached"><span>Overdue</span><strong>{portfolio.breached + portfolio.escalated + portfolio.critical}</strong></div>
      <div className="sla-metric untracked"><span>No deadline</span><strong>{portfolio.untracked}</strong></div>
      <div className="sla-metric untracked"><span>Approval pending</span><strong>{portfolio.pendingApproval}</strong></div>
    </div>
    <div className="sla-filter-row" role="group" aria-label="Filter SLA commitments">
      {([['all', 'All open'], ['approval', 'Approval queue'], ['attention', 'Needs attention'], ['overdue', 'Overdue'], ['untracked', 'Unscheduled']] as const).map(([value, label]) => <button key={value} type="button" className={filter === value ? 'selected' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>
    <div className="sla-work-list">
      {visibleItems.length ? visibleItems.map((item) => <button type="button" className="sla-work-row" key={item.id} onClick={() => onNavigate('Promise ledger')}>
        <span className={`sla-level-mark ${slaLevelClass[item.level as SlaLevel]}`}><AlarmClock size={14} /></span>
        <span className="sla-work-copy"><strong>{item.commitment}</strong><small>{item.customer} · {item.owner}</small></span>
        <span className={`sla-work-status ${slaLevelClass[item.level as SlaLevel]}`}><strong>{getSlaSeverityLabel(item.level)}</strong><small>{item.label}</small></span>
        <ChevronRight size={14} />
      </button>) : <div className="sla-empty"><CheckCircle2 size={16} /><span>{filter === 'overdue' ? 'No overdue items in the current sample.' : filter === 'untracked' ? 'All active commitments have a parseable deadline.' : filter === 'approval' ? 'No candidate promises are awaiting human approval.' : 'No active commitments match this view.'}</span></div>}
    </div>
    <div className="sla-policy-foot"><Gauge size={13} /><span>{attention} items are inside the demonstration watch window. Escalation thresholds are illustrative, not contractual policy.</span></div>
  </DashboardPanel>
}

function WorkspaceIntegrityPanel({ customers, records, commitments, onNavigate }: {
  customers: ReturnType<typeof useDemoData>['customers']
  records: ReturnType<typeof useDemoData>['records']
  commitments: ReturnType<typeof useDemoData>['commitments']
  onNavigate: (module: string) => void
}) {
  const report = useMemo(() => deriveWorkspaceHealth({ customers, records, commitments }), [customers, records, commitments])
  const moduleForIssue = (module: WorkspaceHealthModule) => onNavigate(module)
  const visibleIssues = report.issues.slice(0, 4)
  const scoreTone = report.score >= 95 ? 'healthy' : report.score >= 80 ? 'watch' : 'critical'

  return <DashboardPanel title="Workspace integrity & data quality" hint="Relationship, identifier, deadline and evidence-reference checks across shared records" action="Review workspace data" category="Customers Cases Commitments Evidence & reviews" onAction={() => onNavigate('Settings')}>
    <div className="integrity-overview">
      <div className={`integrity-score ${scoreTone}`}><strong>{report.score}</strong><small>/ 100</small></div>
      <div className="integrity-copy"><strong>{report.grade}</strong><span>{report.checked.customers} customers · {report.checked.cases} cases · {report.checked.commitments} commitments checked</span><p>This score measures sample-data hygiene only. It is not a security certification or backend integrity guarantee.</p></div>
      <div className="integrity-counts"><span className="critical">{report.critical} critical</span><span className="warning">{report.warnings} review</span><span className="info">{report.information} info</span></div>
    </div>
    <div className="integrity-issue-list">
      {visibleIssues.length ? visibleIssues.map((issue) => <button type="button" className="integrity-issue-row" key={issue.id} onClick={() => moduleForIssue(issue.module)}>
        <span className={`integrity-issue-icon ${issue.severity}`}>{issue.severity === 'critical' ? <ShieldAlert size={14} /> : issue.severity === 'warning' ? <AlertTriangle size={14} /> : <Database size={14} />}</span>
        <span><strong>{issue.title}</strong><small>{issue.detail}</small></span>
        <ChevronRight size={14} />
      </button>) : <div className="integrity-clear"><CheckCircle2 size={16} /><span>No data hygiene issues were found in the current sample snapshot.</span></div>}
    </div>
    {report.issues.length > visibleIssues.length && <p className="integrity-more">Showing {visibleIssues.length} of {report.issues.length} findings. Open the relevant module to inspect the underlying records.</p>}
    <div className="integrity-foot"><Activity size={13} /><span>Recomputed automatically whenever shared customer, case or commitment data changes.</span></div>
  </DashboardPanel>
}

export function DashboardDepth({ onNavigate, focusFilter }: { onNavigate: (section: string) => void; focusFilter: string }) {
  const { customers, records, commitments } = useDemoData()
  const metrics = deriveWorkspaceMetrics(customers, records, commitments)
  const [selectedConversation, setSelectedConversation] = useState(records[0]?.customer ?? '')
  const [reviewFilter, setReviewFilter] = useState('Needs review')

  const priorityRecords = useMemo(() => [...records]
    .filter((record) => !isResolvedStatus(record.status) && (record.tone === 'copper' || /overdue|conflict|review|dispute/i.test(record.status)))
    .slice(0, 4), [records])
  const reviewRecords = useMemo(() => records.filter(isNeedsReviewRecord), [records])
  const activeConflictRecords = useMemo(() => records.filter(isActiveConflictRecord), [records])
  const recentEvidence = useMemo(() => records.filter((record) => getRecordProofLevel(record) >= 2).slice(0, 3), [records])
  const completedCommitments = commitments.filter((item) => getCommitmentTiming(item) === 'completed').length
  const selectedRecord = records.find((record) => record.customer === selectedConversation) ?? records[0]
  const customerPortfolio = useMemo(() => customers.map((customer) => {
    const caseCounts = getCustomerCaseCounts(customer.name, records)
    const activeCommitments = commitments.filter((item) => item.customer === customer.name && !['completed', 'cancelled', 'awaiting-approval'].includes(getCommitmentTiming(item)))
    const overdueCommitments = activeCommitments.filter((item) => getCommitmentTiming(item) === 'overdue').length
    const tone = overdueCommitments > 0 || customer.health !== 'Stable' ? (customer.tone || 'brass') : 'sage'
    return { customer, caseCounts, activeCommitments: activeCommitments.length, overdueCommitments, tone }
  }).sort((a, b) => b.overdueCommitments - a.overdueCommitments || b.caseCounts.open - a.caseCounts.open), [customers, records, commitments])

  const customerCaseMax = Math.max(1, ...customerPortfolio.map((item) => item.caseCounts.open + item.caseCounts.resolved))
  const ownerWorkload = useMemo(() => deriveOwnerWorkload(customers, records, commitments), [customers, records, commitments])
  const evidenceCoverage = useMemo(() => deriveEvidenceCoverage(records), [records])

  const actionQueue = useMemo(() => [
    ...commitments.filter((item) => ['overdue', 'due-soon'].includes(getCommitmentTiming(item))).map((item) => ({
      id: `promise-${item.promise}-${item.customer}`, title: item.promise, detail: `${item.customer} · ${item.owner} · ${formatCommitmentDue(item)}`, type: 'commitment' as const, tone: getCommitmentTone(item),
    })),
    ...reviewRecords.map((record) => ({
      id: `record-${record.id}`, title: record.title, detail: `${record.customer} · ${record.id} · proof level ${getRecordProofLevel(record)}`, type: 'evidence' as const, tone: 'copper',
    })),
  ].slice(0, 6), [commitments, reviewRecords])

  return <div className="dashboard-depth" data-focus={focusFilter}>
    <section className="depth-summary-grid" aria-label="Operational summary">
      <article className="depth-summary-card"><div><span>Tracked customer records</span><i><MessageSquareText size={15} /></i></div><strong>{records.length}</strong><small><span className="summary-neutral">Fictional sample cases</span></small><div className="summary-scale"><i style={{ width: `${Math.max(8, Math.min(100, records.length * 12))}%` }} /></div></article>
      <article className="depth-summary-card"><div><span>Customer profiles</span><i><UsersRound size={15} /></i></div><strong>{customers.length}</strong><small>Shared demonstration dataset</small><div className="summary-scale"><i style={{ width: `${Math.max(8, Math.min(100, customers.length * 15))}%` }} /></div></article>
      <article className="depth-summary-card"><div><span>Completed commitments</span><i><BookOpenCheck size={15} /></i></div><strong>{completedCommitments}</strong><small>Of {commitments.length} sample commitments</small><div className="summary-scale"><i style={{ width: `${commitments.length ? completedCommitments / commitments.length * 100 : 0}%` }} /></div></article>
      <article className="depth-summary-card"><div><span>Open contradictions</span><i><AlertTriangle size={15} /></i></div><strong>{activeConflictRecords.length}</strong><small>Requires source review</small><div className="summary-scale copper"><i style={{ width: `${Math.max(8, Math.min(100, activeConflictRecords.length * 24))}%` }} /></div></article>
    </section>

    <OperationalSignalCenter onNavigate={onNavigate} />

    <section className="depth-grid-two">
      <DashboardPanel title="Case distribution by customer" hint="Open and resolved counts grouped from the current case records" action="View analytics" category="Customers Cases" onAction={() => onNavigate('Analytics')}>
        <div className="customer-case-chart" aria-label="Case distribution by customer">
          {customerPortfolio.length ? customerPortfolio.map(({ customer, caseCounts }) => {
            const total = caseCounts.open + caseCounts.resolved
            return <div className="customer-case-row" key={customer.name}>
              <div className="customer-case-row-head"><strong>{customer.name}</strong><small>{total} {total === 1 ? 'case' : 'cases'}</small></div>
              <div className="customer-case-track" role="img" aria-label={`${customer.name}: ${caseCounts.open} open and ${caseCounts.resolved} resolved cases`}>
                <i className="open" style={{ width: `${(caseCounts.open / customerCaseMax) * 100}%` }} />
                <i className="resolved" style={{ width: `${(caseCounts.resolved / customerCaseMax) * 100}%` }} />
              </div>
              <small className="customer-case-breakdown">{caseCounts.open} open · {caseCounts.resolved} resolved</small>
            </div>
          }) : <p className="workspace-note">No customer case records are available for this chart.</p>}
        </div>
        <div className="depth-chart-legend"><span><i className="copper" /> Open cases</span><span><i className="sage" /> Resolved cases</span></div>
      </DashboardPanel>
      <DashboardPanel title="Commitment status" hint="Live status classification from the shared promise ledger" action="Open ledger" category="Commitments" onAction={() => onNavigate('Promise ledger')}>
        <CommitmentDistributionChart commitments={commitments} />
        <div className="commitment-note"><Clock3 size={14} /><span>{metrics.overdueCommitments} overdue commitments in the sample ledger.</span><button type="button" onClick={() => onNavigate('Promise ledger')}>Review</button></div>
      </DashboardPanel>
    </section>

    <section className="depth-grid-two">
      <DashboardPanel title="Priority cases" hint="Sample records flagged for closer review" action="Open inbox" category="Cases Evidence" onAction={() => onNavigate('Support inbox')}>
        <div className="priority-case-list">{priorityRecords.length ? priorityRecords.map((item) => <button className="priority-case-row" key={item.id} type="button" onClick={() => onNavigate(/conflict|dispute/i.test(item.status) ? 'Contradiction watch' : 'Support inbox')}><span className={`priority-rank ${item.tone}`}><AlertTriangle size={14} /></span><span className="priority-case-copy"><strong>{item.customer}<small>{item.id}</small></strong><span>{item.title}</span><small>{item.owner} · {item.date}</small></span><DashboardStatus tone={toneForStatus(item.status)}>{item.status}</DashboardStatus><ChevronRight size={14} /></button>) : <p className="workspace-note">No priority cases are currently flagged in the sample dataset.</p>}</div>
      </DashboardPanel>
      <DashboardPanel title="Upcoming commitments" hint="Open promises from the shared ledger" action="View all" category="Commitments" onAction={() => onNavigate('Promise ledger')}>
        <div className="deadline-list">{commitments.filter((item) => !['completed', 'cancelled'].includes(getCommitmentTiming(item))).sort((a, b) => (getCommitmentDueTimestamp(a) ?? Number.POSITIVE_INFINITY) - (getCommitmentDueTimestamp(b) ?? Number.POSITIVE_INFINITY)).slice(0, 4).map((item) => <div className="deadline-row" key={`${item.promise}-${item.customer}`}><div className={`deadline-time ${getCommitmentTone(item)}`}>{formatCommitmentDue(item)}</div><div><strong>{item.promise}</strong><span>{item.customer} · {item.owner} · {getCommitmentDisplayStatus(item)}</span></div><span className={`deadline-dot ${getCommitmentTone(item)}`} /></div>)}{metrics.openCommitments === 0 && <p className="workspace-note">No open commitments remain in the sample ledger.</p>}</div>
        <div className="deadline-footer"><span>{metrics.openCommitments} open commitments · sample data</span><button type="button" onClick={() => onNavigate('Promise ledger')}>See ledger <ChevronRight size={13} /></button></div>
      </DashboardPanel>
    </section>

    <section className="depth-grid-two">
      <DashboardPanel title="Recent customer records" hint="Recent case activity linked to customer context" action="Go to inbox" category="Customers Cases" onAction={() => onNavigate('Support inbox')}>
        <div className="conversation-list">{records.slice(0, 4).map((item) => <button type="button" className={`conversation-row ${selectedConversation === item.customer ? 'selected' : ''}`} key={item.id} onClick={() => setSelectedConversation(item.customer)}><div className="conversation-initials">{item.customer.split(/\s+/).map((word) => word[0]).join('').replace(/[^A-Z]/gi, '').slice(0, 2).toUpperCase()}</div><div className="conversation-copy"><div><strong>{item.customer}</strong><time>{item.date}</time></div><span>{item.title}</span><small>{item.id} · {item.owner}</small></div><DashboardStatus tone={toneForStatus(item.status)}>{item.status}</DashboardStatus></button>)}</div>
        {selectedRecord && <div className="conversation-context"><MessageSquareText size={14} /><span>Selected: <strong>{selectedRecord.customer}</strong> · {selectedRecord.id} · {selectedRecord.title}</span></div>}
      </DashboardPanel>
      <DashboardPanel title="Evidence review queue" hint="Records whose evidence or outcome needs human review" action="Review resolutions" category="Evidence & reviews" onAction={() => onNavigate('Resolution intelligence')}>
        <div className="review-filter-tabs">{['Needs review', 'Independently confirmed'].map((item) => <button key={item} className={reviewFilter === item ? 'selected' : ''} type="button" onClick={() => setReviewFilter(item)}>{item}</button>)}</div>
        {reviewFilter === 'Needs review' ? <div className="review-task-list">{reviewRecords.length ? reviewRecords.map((record) => <div className="review-task" key={record.id}><span className={`review-icon ${record.tone}`}><FileSearch size={15} /></span><div><strong>{record.title} · {record.customer}</strong><span>{record.status} · proof level {getRecordProofLevel(record)}</span><small>{record.id} · {record.owner}</small></div><button aria-label={`Review ${record.id}`} type="button" onClick={() => onNavigate('Resolution intelligence')}><ChevronRight size={14} /></button></div>) : <p className="workspace-note">No evidence reviews are waiting in this sample.</p>}</div> : <div className="review-complete"><CheckCircle2 size={19} /><div><strong>{records.filter((record) => getRecordProofLevel(record) === 4).length} independently confirmed outcomes</strong><span>Only level-four evidence is shown as independently confirmed.</span></div></div>}
      </DashboardPanel>
    </section>

    <section className="depth-grid-two">
      <DashboardPanel title="Memory intelligence" hint="How sample records connect customer and case context" action="Explore Memory Lab" category="Customers" onAction={() => onNavigate('Memory impact lab')}>
        <div className="memory-insight"><div className="memory-insight-score"><span>Profiles</span><strong>{customers.length}</strong><small>sample customers</small></div><div className="memory-insight-copy"><strong>Customer context is linked across the sample workspace.</strong><p>{records.length} case records and {commitments.length} commitments are available for the demonstration assistant and connected workspaces.</p><div className="memory-source-row"><span><UsersRound size={13} /> {customers.length} customer profiles</span><span><CheckCircle2 size={13} /> {records.length} case records</span></div></div></div>
      </DashboardPanel>
      <DashboardPanel title="Recent evidence & resolutions" hint="Sample outcomes with a recorded proof level" action="View evidence" category="Evidence & reviews" onAction={() => onNavigate('Resolution intelligence')}>
        <div className="evidence-activity-list">{recentEvidence.length ? recentEvidence.map((record) => <div key={record.id}><span className={`evidence-activity-icon ${record.tone}`}><FileCheck2 size={15} /></span><div><strong>{record.title}</strong><span>{record.customer} · proof level {getRecordProofLevel(record)}</span></div><time>{record.date}</time></div>) : <p className="workspace-note">Evidence-linked outcomes will appear here when sample records are added.</p>}</div>
      </DashboardPanel>
    </section>

    <section className="depth-grid-two">
      <DashboardPanel title="Customer portfolio review" hint="Open case and commitment counts calculated from the shared records" action="Open customer directory" category="Customers" onAction={() => onNavigate('Customers')}>
        <div className="portfolio-rows">
          {customerPortfolio.length ? customerPortfolio.map(({ customer, caseCounts, activeCommitments, overdueCommitments, tone }) => <button className="portfolio-row" key={customer.name} type="button" onClick={() => onNavigate('Customers')}>
            <span className="portfolio-avatar">{customer.initials}</span>
            <span className="portfolio-main"><strong>{customer.name}</strong><small>{customer.owner} · {customer.tier}</small></span>
            <span className="portfolio-metrics"><strong>{caseCounts.open}</strong><small>open cases</small></span>
            <span className="portfolio-metrics"><strong>{activeCommitments}</strong><small>active promises</small></span>
            <DashboardStatus tone={overdueCommitments > 0 ? 'copper' : tone}>{overdueCommitments > 0 ? `${overdueCommitments} overdue` : customer.health}</DashboardStatus>
          </button>) : <p className="workspace-note">Customer profiles will appear as they are added to the shared sample workspace.</p>}
        </div>
      </DashboardPanel>
      <DashboardPanel title="Follow-through queue" hint="Items that need a human next step · derived from the shared demo records" action="Review priorities" category="Commitments Evidence & reviews" onAction={() => onNavigate('Promise ledger')}>
        <div className="decision-queue">
          {actionQueue.length ? actionQueue.map((item) => <button className="decision-queue-row" key={item.id} type="button" onClick={() => onNavigate(item.type === 'commitment' ? 'Promise ledger' : 'Resolution intelligence')}>
            <span className={`decision-queue-icon ${item.tone}`}>{item.type === 'commitment' ? <Clock3 size={14} /> : <FileSearch size={14} />}</span>
            <span className="decision-queue-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
            <ChevronRight size={14} />
          </button>) : <p className="workspace-note">No follow-through items are currently flagged in the sample dataset.</p>}
        </div>
        <div className="decision-queue-foot"><span>{actionQueue.length} visible sample actions</span><span>Human review required</span></div>
      </DashboardPanel>
    </section>

    <section className="depth-grid-two">
      <DashboardPanel title="Team ownership & workload" hint="Open cases and commitments grouped by accountable owner" action="Open support inbox" category="Cases Commitments" onAction={() => onNavigate('Support inbox')}>
        {ownerWorkload.length ? <div className="owner-workload-list">{ownerWorkload.slice(0, 6).map((item) => <div className="owner-workload-row" key={item.owner}>
          <div className="owner-workload-identity"><span className="owner-workload-avatar">{item.owner.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{item.owner}</strong><small>{item.activeCases} open cases · {item.activeCommitments} active commitments</small></span></div>
          <div className="owner-workload-meter" role="img" aria-label={`${item.owner}: ${item.attentionScore} attention points`}><i style={{ width: `${Math.max(4, Math.min(100, item.attentionScore / Math.max(1, ownerWorkload[0]?.attentionScore ?? 1) * 100))}%` }} /></div>
          <div className="owner-workload-stat"><strong>{item.attentionScore}</strong><small>load points</small></div>
          <div className="owner-workload-flags">{item.overdueCommitments > 0 && <span className="copper">{item.overdueCommitments} overdue</span>}{item.reviewCases > 0 && <span>{item.reviewCases} review</span>}</div>
        </div>)}</div> : <p className="workspace-note">Owner workload appears here when cases or commitments are assigned.</p>}
        <p className="workspace-note">Load points weight open cases and commitments once, with an additional weight for evidence review and overdue commitments. This is a workload cue, not an employee performance score.</p>
      </DashboardPanel>
      <DashboardPanel title="Evidence source coverage" hint="Traceability of records in the shared sample dataset" action="Open resolution intelligence" category="Evidence & reviews" onAction={() => onNavigate('Resolution intelligence')}>
        <div className="evidence-coverage-summary"><div><strong>{evidenceCoverage.sourceCoveragePercent}%</strong><span>records with source references</span></div><div className="evidence-coverage-meter" role="img" aria-label={`${evidenceCoverage.sourceCoveragePercent}% of records have source references`}><i style={{ width: `${evidenceCoverage.sourceCoveragePercent}%` }} /></div></div>
        <div className="evidence-coverage-rows"><div><span><i className="sage" />Records with source references</span><strong>{evidenceCoverage.withSources}</strong></div><div><span><i className="neutral" />Records without source references</span><strong>{evidenceCoverage.withoutSources}</strong></div><div><span><i className="brass" />Independently confirmed outcomes</span><strong>{evidenceCoverage.independentlyConfirmed}</strong></div></div>
        <p className="workspace-note">A source reference indicates that a record points to supporting material; it does not mean the material has been independently verified.</p>
      </DashboardPanel>
    </section>

    <section className="depth-grid-two">
      <LiveSlaPanel commitments={commitments} onNavigate={onNavigate} />
      <WorkspaceIntegrityPanel customers={customers} records={records} commitments={commitments} onNavigate={onNavigate} />
    </section>

    <section className="depth-activity-strip" data-category="All activity"><div><span className="activity-indicator" /><strong>Dataset status</strong><p>{metrics.openCases} open cases across {customers.length} sample customers</p><time>Local browser snapshot</time></div><div><span className="activity-indicator brass-dot" /><strong>Commitment status</strong><p>{metrics.openCommitments} active commitments · {metrics.overdueCommitments} overdue</p><time>Local browser snapshot</time></div><div><span className="activity-indicator copper-dot" /><strong>Evidence review</strong><p>{metrics.needsReview} records marked for review or evidence follow-up</p><time>Local browser snapshot</time></div><button className="subtle-link" type="button" onClick={() => onNavigate('Security & audit')}>View activity log <ChevronRight size={14} /></button></section>
  </div>
}
