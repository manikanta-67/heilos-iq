'use client'

import { useEffect, useState, type ElementType, type FormEvent, type ReactNode } from 'react'
import { type RecordRow, type CommitmentRecord } from '@/lib/demo-data'

import { getCommitmentBandKey, getToneForCommitment } from '@/lib/metrics'
import { formatCommitmentDue, fromDateTimeLocalValue, getCommitmentDisplayStatus, getCommitmentDueTimestamp, getCommitmentEditableStatus, getCommitmentTiming, getCommitmentTone, isAllowedCommitmentDeadlineEdit, toDateTimeLocalValue } from '@/lib/commitment-logic'
import { getCommitmentApprovalState, isCommitmentApprovalPending } from '@/lib/commitment-approval'

import { useDemoData } from '@/components/demo-data-provider'
import { ChevronDown, ChevronRight, Filter, MoreHorizontal, Search, X } from 'lucide-react'

export type ModuleName = 'Customers' | 'Support inbox' | 'Continuity graph' | 'Promise ledger' | 'Resolution intelligence' | 'Contradiction watch' | 'AI copilot' | 'Memory explorer' | 'Memory impact lab' | 'Voice intelligence' | 'Analytics' | 'Security & audit' | 'Workflow studio' | 'Settings'

export const defaultPreferences: Record<string, boolean> = {
  'Priority case alerts': true,
  'Commitment reminders': true,
  'Weekly operations digest': false,
  'Response grounding': true,
  'Confidence threshold': true,
  'Memory scope': true,
  Transcription: true,
  'Speaker labels': true,
  'Audio retention': false,
  'Customer records': true,
  'Evidence review': true,
  'Export workspace data': false,
}

export const descriptions: Record<ModuleName, string> = {
  Customers: 'A complete relationship view across support history, cases, commitments and verified outcomes.',
  'Support inbox': 'Triage customer conversations with the history and evidence needed to respond with confidence.',
  'Continuity graph': 'Explore the people, events, cases and commitments connected across customer journeys.',
  'Promise ledger': 'Every customer commitment, accountable owner and due date in a reviewable record.',
  'Resolution intelligence': 'See what was resolved, what proves it, and where a stronger confirmation is still needed.',
  'Contradiction watch': 'Find mismatched customer facts before conflicting answers become another support issue.',
  'AI copilot': 'Ask questions across trusted workspace context and inspect the sources behind every answer.',
  'Memory explorer': 'Inspect real Hindsight retain and recall calls against a fixed synthetic support scenario.',
  'Memory impact lab': 'Measure how customer memory changes response quality against a consistent benchmark.',
  'Voice intelligence': 'Review voice conversations, transcripts and follow-up context in one workspace.',
  Analytics: 'Understand performance trends across service, continuity, commitments and evidence quality.',
  'Security & audit': 'Trace access, approvals and sensitive workspace activity with a complete audit record.',
  'Workflow studio': 'Design explainable, human-approved policies that turn continuity signals into consistent operating playbooks.',
  Settings: 'Configure workspace identity, access, notifications and intelligence preferences.',
}

export function SectionTitle({ title, hint, action, onAction }: { title: string; hint?: string | undefined; action?: string | undefined; onAction?: (() => void) | undefined }) {
  return <div className="workspace-section-title"><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div>{action && onAction && <button className="workspace-link" type="button" onClick={onAction}>{action}<ChevronRight size={14} /></button>}</div>
}

export function Status({ children, tone = 'neutral' }: { children: ReactNode; tone?: string }) {
  return <span className={`workspace-status ${tone}`}><i />{children}</span>
}

export function MetricStrip({ items }: { items: { label: string; value: string; change: string; icon: ElementType; tone: string }[] }) {
  return <div className="workspace-metrics">{items.map((item) => {
    const Icon = item.icon
    return <article className="workspace-metric" key={item.label}><div><span>{item.label}</span><i className={`metric-glyph ${item.tone}`}><Icon size={16} /></i></div><strong>{item.value}</strong><small>{item.change}</small></article>
  })}</div>
}

export function DataTable({ rows, query = '', onSelect }: { rows: RecordRow[]; query?: string; onSelect?: (row: RecordRow) => void }) {
  const filtered = rows.filter((row) => `${row.id} ${row.title} ${row.customer} ${row.detail} ${row.owner}`.toLowerCase().includes(query.toLowerCase()))
  return <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>RECORD</th><th>CUSTOMER</th><th>OWNER</th><th>STATUS</th><th>UPDATED</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id} onClick={() => onSelect?.(row)} onKeyDown={(event) => { if (onSelect && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSelect(row) } }} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `Open ${row.title}` : undefined}><td><strong>{row.title}</strong><small>{row.id} · {row.detail}</small></td><td>{row.customer}</td><td>{row.owner}</td><td><Status tone={row.tone}>{row.status}</Status></td><td>{row.date}</td></tr>)}{filtered.length === 0 && <tr><td colSpan={5} className="workspace-empty">No records match this search. Try another customer, case or owner.</td></tr>}</tbody></table></div>
}

export function TrendBars({ values, compact = false, label }: { values: number[]; compact?: boolean; label: string }) {
  const normalizedValues = values.slice(-16)
  const maximum = Math.max(1, ...normalizedValues)
  const displayValues = normalizedValues.length ? normalizedValues : [0]
  return <div className={`trend-bars ${compact ? 'compact' : ''}`} role="img" aria-label={label}>
    {displayValues.map((value, index) => <span key={`${index}-${value}`} title={`${label}: ${value}`} style={{ height: `${Math.max(4, value / maximum * 100)}%` }} />)}
  </div>
}

export function Timeline({ entries }: { entries: { time: string; title: string; detail: string; tone?: string }[] }) {
  return <div className="workspace-timeline">{entries.map((entry) => <div className="timeline-entry" key={`${entry.time}-${entry.title}`}><i className={entry.tone ?? 'sage'} /><div><strong>{entry.title}</strong><p>{entry.detail}</p><time>{entry.time}</time></div></div>)}</div>
}

export function Panel({ title, hint, children, action, onAction }: { title: string; hint?: string | undefined; children: ReactNode; action?: string | undefined; onAction?: (() => void) | undefined }) {
  return <section className="workspace-card"><SectionTitle title={title} hint={hint} action={action} onAction={onAction} />{children}</section>
}

export function ModuleToolbar({ search, setSearch, filter, setFilter, filters = ['All records', 'Needs attention', 'Recently updated'] }: { search: string; setSearch: (value: string) => void; filter: string; setFilter: (value: string) => void; filters?: string[] }) {
  return <div className="workspace-toolbar"><label className="workspace-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records, customers, owners..." aria-label="Search records" />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={13} /></button>}</label><div className="workspace-filter"><Filter size={14} /><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter records">{filters.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></div><button className="workspace-icon-button" type="button" aria-label={filter === (filters[1] ?? '') ? `Show ${filters[0]}` : `Filter by ${filters[1] ?? filters[0]}`} aria-pressed={filter === (filters[1] ?? '')} title={filter === (filters[1] ?? '') ? `Show ${filters[0]}` : `Filter by ${filters[1] ?? filters[0]}`} onClick={() => setFilter(filter === (filters[1] ?? '') ? (filters[0] ?? 'All records') : (filters[1] ?? filters[0] ?? 'All records'))}><MoreHorizontal size={17} /></button></div>
}

export function CommitmentTable({ compact = false, filter = 'All commitments', initialSearch = '' }: { compact?: boolean; filter?: string; initialSearch?: string }) {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<CommitmentRecord | null>(null)
  const [reviewing, setReviewing] = useState<CommitmentRecord | null>(null)
  const [due, setDue] = useState('')
  const [owner, setOwner] = useState('')
  const [status, setStatus] = useState('Open')
  const [editError, setEditError] = useState('')
  const [reviewer, setReviewer] = useState('')
  const [reviewReason, setReviewReason] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [sortBy, setSortBy] = useState<'due' | 'customer' | 'owner' | 'status'>('due')
  const [page, setPage] = useState(0)
  const { commitments: commitmentData, updateCommitment, decideCommitmentApproval } = useDemoData()
  const filtered = commitmentData.filter((item) => {
    const band = getCommitmentBandKey(item)
    if (filter === 'Awaiting approval' && band !== 'awaiting-approval') return false
    if (filter === 'Overdue' && band !== 'overdue') return false
    if (filter === 'Due soon' && !(band === 'active' && getCommitmentTiming(item) === 'due-soon')) return false
    if (filter === 'Completed' && band !== 'completed') return false
    if (filter === 'Cancelled' && band !== 'cancelled') return false
    if (filter === 'On track' && !(band === 'active' && getCommitmentTiming(item) === 'on-track')) return false
    if (filter === 'Unscheduled' && !['missing-deadline', 'invalid-deadline'].includes(band)) return false
    return `${item.promise} ${item.customer} ${item.owner}`.toLowerCase().includes(query.toLowerCase())
  })
  useEffect(() => setPage(0), [query, filter, sortBy])
  useEffect(() => { if (initialSearch) setQuery(initialSearch) }, [initialSearch])
  const sorted = [...filtered].sort((left, right) => {
    if (sortBy === 'due') {
      const leftDue = getCommitmentDueTimestamp(left) ?? Number.POSITIVE_INFINITY
      const rightDue = getCommitmentDueTimestamp(right) ?? Number.POSITIVE_INFINITY
      return leftDue - rightDue
    }
    if (sortBy === 'status') return getCommitmentDisplayStatus(left).localeCompare(getCommitmentDisplayStatus(right), undefined, { sensitivity: 'base' })
    return left[sortBy].localeCompare(right[sortBy], undefined, { sensitivity: 'base' })
  })
  const pageSize = compact ? 3 : 5
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const visible = compact ? sorted.slice(0, pageSize) : sorted.slice(page * pageSize, (page + 1) * pageSize)

  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    const dueAt = fromDateTimeLocalValue(due)
    if (!owner.trim()) {
      setEditError('Enter a responsible employee before saving.')
      return
    }
    if (!dueAt) {
      setEditError('Choose a valid due date and time.')
      return
    }
    if (!isAllowedCommitmentDeadlineEdit(editing, dueAt)) {
      setEditError('A changed deadline must be later than now. An existing overdue deadline can remain unchanged while you update the owner or status.')
      return
    }
    const updatedDeadline = { due: formatCommitmentDue({ due: dueAt, dueAt }), dueAt }
    const saved = updateCommitment(editing.promise, editing.customer, { ...updatedDeadline, owner: owner.trim(), status, tone: getToneForCommitment(status) })
    if (!saved) {
      setEditError('The commitment was not saved. Approval decisions can only be changed through the review workflow.')
      return
    }
    setEditError('')
    setEditing(null)
  }

  function saveApproval(decision: 'approve' | 'reject') {
    if (!reviewing) return
    if (reviewer.trim().length < 2) {
      setReviewError('Enter the name of the human reviewer.')
      return
    }
    if (decision === 'reject' && reviewReason.trim().length < 8) {
      setReviewError('Provide a clear rejection reason of at least 8 characters.')
      return
    }
    const saved = decideCommitmentApproval(reviewing.promise, reviewing.customer, decision, reviewer, reviewReason)
    if (!saved) {
      setReviewError('The decision was not saved. This promise may have already been reviewed or its data may have changed.')
      return
    }
    setReviewError('')
    setReviewing(null)
  }

  return <>
    <div className="inline-table-tools"><label className="workspace-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a commitment" aria-label="Search commitments" /></label><label className="sort-select-label">Sort by<select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} aria-label="Sort commitments"><option value="due">Due date</option><option value="customer">Customer</option><option value="owner">Owner</option><option value="status">Status</option></select></label></div>
    <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>COMMITMENT</th><th>CUSTOMER</th><th>OWNER</th><th>DUE</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{visible.map((item) => <tr key={`${item.promise}-${item.customer}`}><td><strong>{item.promise}</strong></td><td>{item.customer}</td><td>{item.owner}</td><td>{formatCommitmentDue(item)}</td><td><Status tone={getCommitmentTone(item)}>{getCommitmentDisplayStatus(item)}</Status></td><td>{isCommitmentApprovalPending(item) ? <button type="button" className="workspace-link" onClick={() => { setReviewing(item); setReviewer(''); setReviewReason(''); setReviewError('') }}>Review</button> : getCommitmentApprovalState(item) === 'rejected' ? <span className="workspace-note">Decision recorded</span> : <button type="button" className="workspace-link" onClick={() => { setEditing(item); setEditError(''); setDue(toDateTimeLocalValue(item.dueAt ?? (getCommitmentDueTimestamp(item) !== null ? new Date(getCommitmentDueTimestamp(item) as number).toISOString() : undefined))); setOwner(item.owner); setStatus(getCommitmentEditableStatus(item)) }}>Edit</button>}</td></tr>)}{filtered.length === 0 && <tr><td colSpan={6} className="workspace-empty">No commitments match this search or filter.</td></tr>}</tbody></table></div>
    {!compact && filtered.length > pageSize && <div className="table-pager"><span>Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, sorted.length)} of {sorted.length} commitments</span><div><button type="button" className="workspace-secondary" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</button><button type="button" className="workspace-secondary" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Next</button></div></div>}
    {editing && <div className="workspace-modal-scrim" role="presentation"><form className="workspace-modal" onSubmit={saveEdit} aria-label="Edit commitment"><div className="workspace-modal-head"><div><span className="eyebrow-small">PROMISE LEDGER</span><h3>Edit commitment</h3></div><button type="button" className="workspace-icon-button" aria-label="Close editor" onClick={() => { setEditing(null); setEditError('') }}><X size={15} /></button></div><p className="workspace-modal-description">{editing.promise} · {editing.customer}</p><label>Responsible employee<input value={owner} onChange={(event) => setOwner(event.target.value)} required maxLength={80} /></label><label>Due date and time<input type="datetime-local" value={due} onChange={(event) => { setDue(event.target.value); setEditError('') }} required /></label>{editError && <p className="workspace-form-error" role="alert">{editError}</p>}<label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}>{['Open', 'In Progress', 'Completed', 'Cancelled'].map((item) => <option key={item}>{item}</option>)}</select></label><p className="workspace-note">Changing a promise's review decision requires the separate approval workflow.</p><div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="workspace-primary">Save changes</button></div></form></div>}
    {reviewing && <div className="workspace-modal-scrim" role="presentation"><section className="workspace-modal" role="dialog" aria-modal="true" aria-labelledby="promise-review-title"><div className="workspace-modal-head"><div><span className="eyebrow-small">PROMISE LEDGER · HUMAN REVIEW</span><h3 id="promise-review-title">Review candidate promise</h3></div><button type="button" className="workspace-icon-button" aria-label="Close review" onClick={() => setReviewing(null)}><X size={15} /></button></div><p className="workspace-modal-description"><strong>{reviewing.promise}</strong><br />{reviewing.customer} · owner {reviewing.owner} · due {formatCommitmentDue(reviewing)}</p><label>Reviewer name<input autoFocus value={reviewer} onChange={(event) => { setReviewer(event.target.value); setReviewError('') }} required minLength={2} maxLength={120} placeholder="Name of authorised reviewer" /></label><label>Review note<textarea value={reviewReason} onChange={(event) => { setReviewReason(event.target.value); setReviewError('') }} maxLength={500} rows={3} placeholder="Why is this promise appropriate? For rejection, explain the reason." /></label><p className="workspace-note">This demo records a self-entered reviewer name and local timestamp. Production must derive reviewer identity and permission from the authenticated server session.</p>{reviewError && <p className="workspace-form-error" role="alert">{reviewError}</p>}<div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => saveApproval('reject')}>Reject suggestion</button><button type="button" className="workspace-primary" onClick={() => saveApproval('approve')}>Approve promise</button></div></section></div>}
  </>
}
