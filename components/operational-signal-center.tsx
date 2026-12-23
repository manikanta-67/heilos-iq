'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertOctagon, AlarmClock, ArrowUpRight, CheckCircle2,
  ChevronDown, ClipboardCheck, Clock3, FileSearch,
  UsersRound,
} from 'lucide-react'
import { useDemoData } from '@/components/demo-data-provider'
import {
  deriveOperationalSignals,
  getOperationalSignalPriorityLabel,
  type OperationalSignal,
  type SignalCategory,
} from '@/lib/operational-signals'

const SNOOZE_KEY = 'heilos-iq-signal-snoozes-v1'
type SignalFilter = 'all' | SignalCategory

type SnoozeMap = Record<string, number>

function readSnoozes(): SnoozeMap {
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY)
    if (!raw || raw.length > 20_000) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: SnoozeMap = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (key.length > 500 || typeof value !== 'number' || !Number.isFinite(value)) continue
      if (value > Date.now() && value < Date.now() + 7 * 24 * 60 * 60 * 1000) result[key] = value
    }
    return result
  } catch {
    return {}
  }
}

function SignalIcon({ item }: { item: OperationalSignal }) {
  if (item.kind === 'commitment-overdue' || item.kind === 'commitment-due-soon' || item.kind === 'commitment-awaiting-approval') return <AlarmClock size={15} />
  if (item.kind === 'commitment-unscheduled') return <Clock3 size={15} />
  if (item.kind === 'contradiction-review') return <AlertOctagon size={15} />
  if (item.kind === 'evidence-review') return <FileSearch size={15} />
  if (item.kind === 'customer-health') return <UsersRound size={15} />
  return <Activity size={15} />
}

export function OperationalSignalCenter({ onNavigate }: { onNavigate: (module: string) => void }) {
  const { customers, records, commitments } = useDemoData()
  const [now, setNow] = useState(() => Date.now())
  const [filter, setFilter] = useState<SignalFilter>('all')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [snoozes, setSnoozes] = useState<SnoozeMap>({})
  const [showSnoozed, setShowSnoozed] = useState(false)

  useEffect(() => {
    setNow(Date.now())
    setSnoozes(readSnoozes())
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    const onVisible = () => { if (document.visibilityState === 'visible') setNow(Date.now()) }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const portfolio = useMemo(() => deriveOperationalSignals({ customers, records, commitments, now }), [customers, records, commitments, now])
  const visibleItems = useMemo(() => portfolio.items.filter((item) => {
    if (filter !== 'all' && item.category !== filter) return false
    const snoozed = (snoozes[item.id] ?? 0) > now
    return showSnoozed || !snoozed
  }), [portfolio.items, filter, snoozes, now, showSnoozed])
  const hiddenCount = portfolio.items.filter((item) => (snoozes[item.id] ?? 0) > now).length
  const displayItems = visibleItems.slice(0, 6)

  function snooze(item: OperationalSignal) {
    const next: SnoozeMap = { ...snoozes, [item.id]: Date.now() + 60 * 60 * 1000 }
    const entries = Object.entries(next) as Array<[string, number]>
    const bounded = Object.fromEntries(entries.filter(([, until]) => until > Date.now()).slice(-100)) as SnoozeMap
    setSnoozes(bounded)
    try { window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(bounded)) } catch { /* Session view still updates if storage is unavailable. */ }
  }

  function clearSnoozes() {
    setSnoozes({})
    try { window.localStorage.removeItem(SNOOZE_KEY) } catch { /* In-memory view remains available. */ }
  }

  return <section className="panel signal-center-panel" data-category="Customers Cases Commitments Evidence" aria-labelledby="signal-center-title">
    <div className="signal-center-heading">
      <div>
        <span className="eyebrow-small">CONTINUITY INTELLIGENCE</span>
        <h2 id="signal-center-title">Continuity Signal Desk</h2>
        <p>One explainable queue for deadlines, case evidence and customer health.</p>
      </div>
      <div className="signal-live-state"><i /> Rules engine <span>·</span> {now ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(now) : 'Initialising'}</div>
    </div>

    <div className="signal-summary-grid" aria-label="Signal priority totals">
      <div className="signal-summary critical"><span>Critical</span><strong>{portfolio.critical}</strong></div>
      <div className="signal-summary high"><span>High</span><strong>{portfolio.high}</strong></div>
      <div className="signal-summary medium"><span>Medium</span><strong>{portfolio.medium}</strong></div>
      <div className="signal-summary low"><span>Low</span><strong>{portfolio.low}</strong></div>
    </div>

    <div className="signal-toolbar">
      <div className="signal-filters" role="group" aria-label="Filter continuity signals">
        {([
          ['all', 'All signals', portfolio.total],
          ['commitment', 'Commitments', portfolio.byCategory.commitment],
          ['case', 'Cases & evidence', portfolio.byCategory.case],
          ['customer', 'Customers', portfolio.byCategory.customer],
        ] as const).map(([value, label, count]) => <button key={value} type="button" className={filter === value ? 'active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}<span>{count}</span></button>)}
      </div>
      <div className="signal-toolbar-actions">
        {hiddenCount > 0 && <button type="button" className={showSnoozed ? 'active' : ''} onClick={() => setShowSnoozed((value) => !value)}>{showSnoozed ? 'Hide snoozed' : `Show snoozed (${hiddenCount})`}</button>}
        {Object.keys(snoozes).length > 0 && <button type="button" onClick={clearSnoozes}>Clear snoozes</button>}
      </div>
    </div>

    <div className="signal-list">
      {displayItems.length ? displayItems.map((item) => {
        const expanded = expandedId === item.id
        const snoozed = (snoozes[item.id] ?? 0) > now
        return <article className={`signal-item ${item.priority} ${expanded ? 'expanded' : ''}`} data-category={item.category} data-signal-kind={item.kind} key={item.id}>
          <button className="signal-item-main" type="button" aria-expanded={expanded} onClick={() => setExpandedId(expanded ? null : item.id)}>
            <span className={`signal-item-icon ${item.priority}`}><SignalIcon item={item} /></span>
            <span className="signal-item-copy"><strong>{item.title}</strong><small>{item.customer} · {item.owner}</small><span>{item.summary}</span></span>
            <span className={`signal-priority ${item.priority}`}>{getOperationalSignalPriorityLabel(item.priority)}<small>{item.score}/100</small></span>
            <ChevronDown className={expanded ? 'rotated' : ''} size={15} />
          </button>
          {expanded && <div className="signal-detail">
            <div className="signal-recommendation"><strong>Recommended next action</strong><p>{item.recommendedAction}</p></div>
            <div className="signal-detail-columns">
              <div><strong>Why this surfaced</strong><ul>{item.rationale.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>
              <div><strong>Suggested review playbook</strong><ol>{item.playbook.map((step) => <li key={step}>{step}</li>)}</ol></div>
            </div>
            <div className="signal-detail-footer"><span>Source: shared demo record · {item.entityId}</span><div><button type="button" className="signal-snooze" onClick={() => snooze(item)}>{snoozed ? 'Snoozed' : 'Snooze 1 hour'}</button><button type="button" className="signal-open" onClick={() => onNavigate(item.destination)}>Open {item.destination}<ArrowUpRight size={13} /></button></div></div>
          </div>}
        </article>
      }) : <div className="signal-empty"><CheckCircle2 size={19} /><strong>No signals in this view</strong><span>{showSnoozed ? 'No matching records are currently available.' : hiddenCount ? `${hiddenCount} signal(s) are snoozed. You can show them above.` : 'The current shared records do not require attention in this category.'}</span></div>}
    </div>

    <div className="signal-center-footer"><span><ClipboardCheck size={14} /> {portfolio.total} signal(s) evaluated from {customers.length} customers, {records.length} cases and {commitments.length} commitments.</span><span>Rule-based demonstration · no AI inference or external service call.</span></div>
  </section>
}
