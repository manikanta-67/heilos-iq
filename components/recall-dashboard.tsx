'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  Bell,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Command,
  Database,
  FileCheck2,
  FileClock,
  FileSearch,
  Filter,
  Headphones,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Workflow,
  X,
} from 'lucide-react'
import { RecallAssistant } from '@/components/recall-assistant'
import { CommandPalette, type PaletteAction, type WorkspaceCommand } from '@/components/command-palette'
import { RecallWorkspaces } from '@/components/recall-workspaces'
import { DashboardDepth } from '@/components/dashboard-depth'
import { useDemoData } from '@/components/demo-data-provider'
import { demoSnapshotLabel } from '@/lib/demo-data'
import { deriveWorkspaceMetrics, isActiveConflictRecord } from '@/lib/metrics'
import { ProofDistributionChart } from '@/components/charts/proof-distribution-chart'
import { formatCommitmentDue, getCommitmentDisplayStatus, getCommitmentDueTimestamp, getCommitmentTiming, getCommitmentTone } from '@/lib/commitment-logic'
import { ThemeSelector } from '@/components/theme-selector'
import { deriveRecordActivitySeries } from '@/lib/analytics'
import { getAuditRelativeTime } from '@/lib/audit'
import Image from 'next/image'

const navigation = [
  { label: 'Command centre', icon: LayoutDashboard, active: true },
  { label: 'Customers', icon: UsersRound },
  { label: 'Support inbox', icon: MessageSquareText },
  { label: 'Continuity graph', icon: Activity },
  { label: 'Promise ledger', icon: BookOpenCheck },
  { label: 'Resolution intelligence', icon: FileCheck2 },
  { label: 'Contradiction watch', icon: AlertTriangle },
  { label: 'AI copilot', icon: Sparkles },
  { label: 'Memory explorer', icon: Database },
  { label: 'Memory impact lab', icon: FileSearch },
  { label: 'Voice intelligence', icon: Headphones },
  { label: 'Analytics', icon: Activity },
  { label: 'Security & audit', icon: ShieldCheck },
  { label: 'Workflow studio', icon: Workflow },
  { label: 'Settings', icon: Settings2 },
]

function SectionHeading({ title, action, onAction }: { title: string; action?: string | undefined; onAction?: (() => void) | undefined }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action && onAction && <button className="subtle-link" type="button" onClick={onAction}>{action}<ChevronRight size={14} /></button>}
    </div>
  )
}

export function RecallDashboard() {
  const { customers: customerData, records: recordData, commitments: commitmentData, auditEvents, storageStatus } = useDemoData()
  const [clockNow, setClockNow] = useState(() => Date.now())
  const metrics = useMemo(
    () => deriveWorkspaceMetrics(customerData, recordData, commitmentData, clockNow),
    [customerData, recordData, commitmentData, clockNow],
  )
  const [activeNav, setActiveNav] = useState('Command centre')
  useEffect(() => {
    const refreshClock = () => setClockNow(Date.now())
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refreshClock()
    }
    const timer = window.setInterval(refreshClock, 60_000)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])
  const [displayName, setDisplayName] = useState('Manikanta')
  const [menuOpen, setMenuOpen] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null)
  const [range, setRange] = useState('Last 30 days')
  const [rangeOpen, setRangeOpen] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [priorityVisible, setPriorityVisible] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [workspaceCommand, setWorkspaceCommand] = useState<WorkspaceCommand | null>(null)
  const [focusFilter, setFocusFilter] = useState('All activity')
  const [focusFilterOpen, setFocusFilterOpen] = useState(false)
  const [activityOffset, setActivityOffset] = useState(0)
  const recentAuditEvents = auditEvents.slice(0, 5)
  const activityCount = recentAuditEvents.length
  const activityDays = range === 'Last 7 days' ? 7 : range === 'Last 90 days' ? 90 : 30
  const activitySeries = useMemo(() => deriveRecordActivitySeries(recordData, activityDays as 7 | 30 | 90, clockNow), [recordData, activityDays, clockNow])
  const chartWidth = 588
  const chartHeight = 112
  const chartX = (index: number) => (index / Math.max(1, activitySeries.buckets.length - 1)) * chartWidth
  const chartY = (value: number) => chartHeight - 8 - (value / activitySeries.maxValue) * (chartHeight - 16)
  const activeCasePoints = activitySeries.buckets.map((bucket, index) => `${chartX(index)},${chartY(bucket.active)}`).join(' ')
  const resolvedCasePoints = activitySeries.buckets.map((bucket, index) => `${chartX(index)},${chartY(bucket.resolved)}`).join(' ')
  const activeCaseTotal = activitySeries.buckets.reduce((sum, bucket) => sum + bucket.active, 0)
  const resolvedCaseTotal = activitySeries.buckets.reduce((sum, bucket) => sum + bucket.resolved, 0)
  const chartScaleLabels = [activitySeries.maxValue, Math.ceil(activitySeries.maxValue * .75), Math.ceil(activitySeries.maxValue * .5), Math.ceil(activitySeries.maxValue * .25), 0]

  useEffect(() => {
    const readProfileName = () => {
      try {
        const raw = window.localStorage.getItem('heilos-iq-settings-v1') ?? window.localStorage.getItem('heilos-recalliq-settings-v1')
        if (!raw) return
        const parsed: unknown = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && 'profile' in parsed) {
          const profile = (parsed as { profile?: { displayName?: unknown } }).profile
          if (typeof profile?.displayName === 'string' && profile.displayName.trim()) {
            setDisplayName(profile.displayName.trim())
          }
        }
      } catch {
        // Keep the default display name if saved settings are malformed or unavailable.
      }
    }
    readProfileName()
    window.addEventListener('heilos-iq-profile-change', readProfileName)
    return () => window.removeEventListener('heilos-iq-profile-change', readProfileName)
  }, [])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      // Avoid hijacking the browser's Ctrl/Cmd+Shift+N private-window shortcut.
      } else if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setActiveNav('Support inbox')
        setWorkspaceCommand({ kind: 'create-case' })
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  // Treat the mobile navigation drawer as a modal interaction: keep keyboard
  // focus inside it, prevent background scrolling, and return focus to its trigger.
  useEffect(() => {
    if (!menuOpen || !window.matchMedia('(max-width: 780px)').matches) return

    const sidebar = sidebarRef.current
    if (!sidebar) return

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    const focusableSelector = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    const getFocusable = () => Array.from(sidebar.querySelectorAll<HTMLElement>(focusableSelector))
    document.body.style.overflow = 'hidden'

    const frame = window.requestAnimationFrame(() => {
      const first = getFocusable()[0]
      first?.focus()
    })

    const handleDrawerKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenuOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = getFocusable()
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleDrawerKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', handleDrawerKeyDown)
      document.body.style.overflow = previousOverflow
      if (mobileMenuButtonRef.current?.isConnected) mobileMenuButtonRef.current.focus()
      else if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [menuOpen])

  const activeConflictCount = useMemo(() => recordData.filter(isActiveConflictRecord).length, [recordData])
  const navigationItems = useMemo(() => navigation.map((item) => {
    const count = item.label === 'Support inbox' ? metrics.openCases
      : item.label === 'Promise ledger' ? metrics.openCommitments
      : item.label === 'Contradiction watch' ? activeConflictCount
      : 0
    return { ...item, badge: count > 0 ? String(count) : undefined }
  }), [metrics.openCases, metrics.openCommitments, activeConflictCount])

  function handlePaletteSelect(action: PaletteAction) {
    if (action.kind === 'navigate') {
      setWorkspaceCommand(null)
      setActiveNav(action.module)
      setMenuOpen(false)
      return
    }
    setWorkspaceCommand(action.command)
    setActiveNav(action.module)
    setMenuOpen(false)
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside ref={sidebarRef} className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} aria-label="Workspace sidebar" role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen ? true : undefined}>
        <div className="brand-row">
          <div className="brand-logo-frame">
            <Image src="/heilos-iq-logo.webp" alt="HEILOS IQ — Remember. Understand. Verify. Improve." width={402} height={171} priority className="brand-full-logo" />
          </div>
          <button type="button" className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}><X size={18} /></button>
        </div>
        <div className="workspace-switcher">
          <div className="workspace-avatar">H</div>
          <div className="workspace-copy"><span>HEILOS Support</span><small>Enterprise workspace</small></div>
          <ChevronDown size={15} />
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav id="primary-navigation" aria-label="Main navigation" className="main-nav">
          {navigationItems.map(({ label, icon: Icon, badge }) => {
            const badgeId = badge
              ? `nav-badge-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
              : undefined
            return (
              <button
                key={label}
                type="button"
                className={`nav-item ${activeNav === label ? 'selected' : ''}`}
                aria-label={label}
                aria-describedby={badgeId}
                aria-current={activeNav === label ? 'page' : undefined}
                onClick={() => { setActiveNav(label); setMenuOpen(false) }}
              >
                <Icon size={16} strokeWidth={1.75} />
                <span>{label}</span>
                {badge && <small id={badgeId} className="nav-badge" aria-label={`${badge} items`}>{badge}</small>}
              </button>
            )
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className={`storage-note storage-note-${storageStatus}`} role="status" aria-live="polite">
            <span className={`online-dot ${storageStatus}`} />
            <span className="storage-note-copy"><strong>Demo workspace</strong><small>{storageStatus === 'loading' ? 'Loading saved data…' : storageStatus === 'saved' ? 'Changes saved in this browser' : storageStatus === 'quota-exceeded' ? 'Storage limit reached · export a backup' : 'Session only · browser storage unavailable'}</small></span>
          </div>
          <button className="profile-row" type="button" onClick={() => setActiveNav('Settings')}>
          <div className="profile-avatar">{displayName.trim().charAt(0).toUpperCase()}</div>
          <div className="profile-copy"><span>{displayName}</span><small>Support lead</small></div>
            <MoreHorizontal size={17} />
          </button>
        </div>
      </aside>
      {menuOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}

      <div className="main-column">
        <header className="topbar">
          <button ref={mobileMenuButtonRef} type="button" className="icon-button mobile-menu" aria-label="Open navigation" aria-controls="primary-navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={19} /></button>
          <Image src="/heilos-iq-icon.png" alt="HEILOS IQ" width={30} height={30} className="topbar-brand-icon" />
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={13} /><strong>{activeNav}</strong></div>
          <div className="environment-pill" role="status" aria-label="Frontend preview using fictional browser-local demonstration data">
            <span aria-hidden="true" />
            Frontend preview
            <small>local demo data</small>
          </div>
          <div className="topbar-actions">
            <button className="global-search" type="button" aria-label="Open command palette to search modules and records" aria-haspopup="dialog" onClick={() => setPaletteOpen(true)}><Search size={15} /><span>Search modules, customers and cases...</span><kbd><Command size={11} /> K</kbd></button>
            <ThemeSelector />
            <div className="notice-wrap"><button type="button" className="icon-button top-icon" aria-label="Help" aria-controls="preview-help-popover" aria-expanded={helpOpen} onClick={() => setHelpOpen((value) => !value)}><CircleHelp size={17} /></button>{helpOpen && <div id="preview-help-popover" className="notification-popover" role="region" aria-label="HEILOS IQ preview help"><strong>HEILOS IQ preview help</strong><p>Explore 13 core workspaces plus Command Centre and Settings. Records and integrations in this build are fictional frontend demonstrations.</p></div>}</div>
            <div className="notice-wrap">
              <button type="button" className="icon-button top-icon" aria-label="Notifications" aria-controls="notification-popover" aria-expanded={noticeOpen} onClick={() => setNoticeOpen(!noticeOpen)}><Bell size={17} />{(metrics.overdueCommitments + metrics.needsReview) > 0 && <i className="notification-dot" />}</button>
              {noticeOpen && <div id="notification-popover" className="notification-popover" role="region" aria-label="Items needing attention"><strong>{metrics.overdueCommitments + metrics.needsReview} items need attention</strong><p>{metrics.overdueCommitments} overdue commitments and {metrics.needsReview} cases marked for evidence or conflict review.</p><button type="button" className="notification-action" onClick={() => { setActiveNav('Promise ledger'); setNoticeOpen(false) }}>Open promise ledger</button><button type="button" className="notification-action" onClick={() => { setActiveNav('Resolution intelligence'); setNoticeOpen(false) }}>Review evidence</button></div>}
            </div>
            <button type="button" className="top-profile" aria-label="Open settings" onClick={() => setActiveNav('Settings')}><div className="profile-avatar small">{displayName.trim().charAt(0).toUpperCase()}</div><ChevronDown size={14} /></button>
          </div>
        </header>

        <main className="page-content" id="main-content" tabIndex={-1}>
          {activeNav === 'Command centre' ? <>
          <section className="page-intro">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> DEMO SNAPSHOT · {demoSnapshotLabel.toUpperCase()}</div>
              <h1>Welcome back, {displayName.trim().split(/\s+/)[0] || 'there'}<span>.</span></h1>
              <p>Here&apos;s the continuity picture across your customer relationships.</p>
            </div>
            <div className="intro-actions">
              <div className="range-wrap">
                <button type="button" className="range-button" aria-expanded={rangeOpen} aria-controls="dashboard-range-options" onClick={() => setRangeOpen(!rangeOpen)}><Clock3 size={15} />{range}<ChevronDown size={14} /></button>
                {rangeOpen && <div className="range-menu" id="dashboard-range-options" role="group" aria-label="Dashboard date range">{['Last 7 days', 'Last 30 days', 'Last 90 days'].map((item) => <button type="button" key={item} onClick={() => { setRange(item); setRangeOpen(false) }}>{item}{range === item && <Check size={14} />}</button>)}</div>}
              </div>
              <div className="focus-filter-wrap"><button className="filter-button" type="button" aria-expanded={focusFilterOpen} aria-controls="dashboard-focus-options" onClick={() => setFocusFilterOpen(!focusFilterOpen)}><Filter size={14} /><span>{focusFilter === 'All activity' ? 'Filters' : focusFilter}</span><ChevronDown size={13} /></button>{focusFilterOpen && <div className="focus-filter-menu" id="dashboard-focus-options" role="group" aria-label="Focus dashboard sections"><strong>Focus dashboard</strong><p>Filter the operational panels below; headline totals remain visible for context.</p>{['All activity', 'Customers', 'Cases', 'Commitments', 'Evidence & reviews'].map((item) => <button key={item} type="button" aria-pressed={focusFilter === item} onClick={() => { setFocusFilter(item); setFocusFilterOpen(false) }}><span>{item}</span>{focusFilter === item && <Check size={14} />}</button>)}</div>}</div>
            </div>
          </section>

          {priorityVisible && <section className="signal-strip" aria-label="Priority alerts">
            <div className="signal-icon"><AlertTriangle size={16} /></div>
            <div className="signal-copy"><strong>{metrics.overdueCommitments + metrics.needsReview} items need a closer look</strong><span>{metrics.overdueCommitments} overdue commitments and {metrics.needsReview} records marked for evidence or conflict review.</span></div>
            <button type="button" className="signal-action" onClick={() => setActiveNav('Promise ledger')}>Review priorities <ChevronRight size={14} /></button>
            <button type="button" className="signal-dismiss" aria-label="Dismiss alert" onClick={() => setPriorityVisible(false)}><X size={15} /></button>
          </section>}

          <section className="metric-grid" aria-label="Workspace overview">
            <article className="metric-card"><div className="metric-top"><span>Open cases</span><span className="metric-icon sage"><MessageSquareText size={16} /></span></div><strong>{metrics.openCases}</strong><div className="metric-foot"><span className="metric-change neutral">Shared records</span><span>sample dataset</span><div className="mini-bars"><i /><i /><i /><i /><i /><i /><i /><i /></div></div></article>
            <article className="metric-card"><div className="metric-top"><span>Active customers</span><span className="metric-icon sage"><UsersRound size={16} /></span></div><strong>{metrics.customers}</strong><div className="metric-foot"><span className="metric-change neutral">Shared profiles</span><span>sample dataset</span><div className="mini-bars"><i /><i /><i /><i /><i /><i /><i /><i /></div></div></article>
            <article className="metric-card"><div className="metric-top"><span>Open commitments</span><span className="metric-icon brass"><BookOpenCheck size={16} /></span></div><strong>{metrics.openCommitments}</strong><div className="metric-foot"><span className="metric-change neutral">{metrics.dueSoonCommitments} due / in progress</span><span>shared ledger</span><div className="mini-bars bars-brass"><i /><i /><i /><i /><i /><i /><i /><i /></div></div></article>
            <article className="metric-card"><div className="metric-top"><span>Needs verification</span><span className="metric-icon copper"><ShieldCheck size={16} /></span></div><strong>{metrics.needsReview}</strong><div className="metric-foot"><span className="metric-change alert">Human review</span><span>evidence / conflict flags</span><div className="mini-bars bars-copper"><i /><i /><i /><i /><i /><i /><i /><i /></div></div></article>
          </section>

          <section className="overview-grid" aria-label="Workspace analytics">
            <article className="panel trend-panel">
              <div className="panel-heading"><div><SectionHeading title="Case update activity" /><p className="panel-description">Grouped from the saved update dates on shared case records</p></div><span className="chart-period-tag">{range}</span></div>
              <p className="panel-description chart-range-context">Current sample records · status reflects each record now, not its status at the historical date</p>
              <div className="chart-legend"><span><i className="legend-dot open-dot" /> Active records</span><span><i className="legend-dot resolved-dot" /> Resolved records</span><span className="chart-total"><strong>{activitySeries.plottedRecords}</strong> plotted records</span></div>
              <div className="chart-area">
                <div className="chart-y-labels">{chartScaleLabels.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}</div>
                <div className="chart-main"><div className="chart-gridlines"><i /><i /><i /><i /><i /></div><svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" role="img" aria-label={`${range} case updates: ${activeCaseTotal} active and ${resolvedCaseTotal} resolved records`}><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#EF8145" stopOpacity=".16" /><stop offset="100%" stopColor="#EF8145" stopOpacity="0" /></linearGradient></defs><polygon points={`0,${chartHeight} ${activeCasePoints} ${chartWidth},${chartHeight}`} fill="url(#chart-fill)" /><polyline points={resolvedCasePoints} fill="none" stroke="var(--sage)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 4" /><polyline points={activeCasePoints} fill="none" stroke="var(--orange)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />{activitySeries.buckets.map((bucket, index) => <g key={`${bucket.label}-${index}`}><circle cx={chartX(index)} cy={chartY(bucket.active)} r="3.5" fill="var(--card)" stroke="var(--orange)" strokeWidth="2"><title>{`${bucket.label}: ${bucket.active} active records`}</title></circle><circle cx={chartX(index)} cy={chartY(bucket.resolved)} r="3.5" fill="var(--card)" stroke="var(--sage)" strokeWidth="2"><title>{`${bucket.label}: ${bucket.resolved} resolved records`}</title></circle></g>)}</svg><div className="chart-x-labels">{activitySeries.buckets.map((bucket, index) => <span key={`${bucket.label}-${index}`}>{index % 2 === 0 || index === activitySeries.buckets.length - 1 ? bucket.label : ''}</span>)}</div></div>
              </div>
              <p className="panel-description chart-range-context">{activitySeries.undatedRecords ? `${activitySeries.undatedRecords} records have unreadable dates and are excluded from this chart.` : 'All sample records have a usable update date.'} This is a record-date view, not a production event stream.</p>
            </article>

            <article className="panel proof-panel">
              <div className="panel-heading"><div><SectionHeading title="Resolution proof" /><p className="panel-description">Evidence quality across closed cases</p></div><button type="button" className="icon-button panel-more" aria-label="Open resolution intelligence" onClick={() => setActiveNav('Resolution intelligence')}><MoreHorizontal size={18} /></button></div>
              <ProofDistributionChart records={recordData} compact />
              <p className="panel-description">Proof bands are calculated from each case&apos;s saved proof level. Level 4 alone counts as independently confirmed; claimed and unknown cases remain separate.</p>
              <button type="button" className="panel-link" onClick={() => setActiveNav('Resolution intelligence')}>Explore resolution records <ChevronRight size={14} /></button>
            </article>
          </section>

          <section className="lower-grid">
            <article className="panel commitments-panel">
              <div className="panel-heading"><div><SectionHeading title="Promises to keep" action="View ledger" onAction={() => setActiveNav('Promise ledger')} /><p className="panel-description">A few commitments that deserve attention</p></div><button type="button" className="icon-button panel-more" aria-label="Open promise ledger" onClick={() => setActiveNav('Promise ledger')}><MoreHorizontal size={18} /></button></div>
              <div className="table-wrap"><table><thead><tr><th>COMMITMENT</th><th>OWNER</th><th>DUE</th><th>STATUS</th></tr></thead><tbody>{commitmentData.filter((item) => !['completed', 'cancelled', 'awaiting-approval'].includes(getCommitmentTiming(item))).sort((a, b) => (getCommitmentDueTimestamp(a) ?? Number.POSITIVE_INFINITY) - (getCommitmentDueTimestamp(b) ?? Number.POSITIVE_INFINITY)).slice(0, 4).map((item) => <tr key={item.promise + item.customer}><td><strong>{item.promise}</strong><span>{item.customer}</span></td><td>{item.owner}</td><td>{formatCommitmentDue(item)}</td><td><span className={`status-pill ${getCommitmentTone(item) === 'copper' ? 'late' : getCommitmentTone(item) === 'brass' ? 'today' : getCommitmentTone(item) === 'sage' ? 'progress' : 'open'}`}><i />{getCommitmentDisplayStatus(item)}</span></td></tr>)}</tbody></table></div>
            </article>
            <article className="panel activity-panel">
              <div className="panel-heading"><div><SectionHeading title="Recent activity" action="Activity log" onAction={() => setActiveNav('Security & audit')} /><p className="panel-description">Seeded example events and changes made in this browser</p></div><button type="button" className="icon-button panel-more" aria-label="Open activity log" onClick={() => setActiveNav('Security & audit')}><MoreHorizontal size={18} /></button></div>
              <div className="activity-list">{activityCount ? [...recentAuditEvents.slice(activityOffset), ...recentAuditEvents.slice(0, activityOffset)].slice(0, 4).map((item) => <div className="activity-row" key={item.id}><div className={`activity-avatar ${item.severity === 'attention' ? 'copper' : item.severity === 'success' ? 'sage' : 'brass'}`}>{item.actor.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div><div className="activity-detail"><p><strong>{item.actor}</strong> {item.action.toLowerCase()} <button type="button" className="activity-target" onClick={() => setActiveNav(item.entityType === 'Commitment' ? 'Promise ledger' : item.entityType === 'Customer' ? 'Customers' : item.entityType === 'Workspace' ? 'Settings' : 'Support inbox')}>{item.entityId}</button></p><span>{getAuditRelativeTime(item.at)} · {item.summary}</span></div><ChevronRight size={14} /></div>) : <p className="workspace-note">Your local workspace changes will appear here as you work.</p>}</div>
              <div className="activity-footer"><span className="activity-indicator" />Browser-local activity · not a server audit trail <button type="button" aria-label="Previous update order" disabled={activityCount < 2} onClick={() => setActivityOffset((value) => (value + activityCount - 1) % activityCount)}><ChevronLeft size={13} /></button><button type="button" aria-label="Next update order" disabled={activityCount < 2} onClick={() => setActivityOffset((value) => (value + 1) % activityCount)}><ChevronRight size={13} /></button></div>
            </article>
          </section>

          <DashboardDepth onNavigate={setActiveNav} focusFilter={focusFilter} />
          <footer className="page-footer"><span>HEILOS IQ <i /> Remember · Understand · Verify · Improve</span><span>Fictional sample records <i /> Snapshot: {demoSnapshotLabel}</span></footer>
          </> : <RecallWorkspaces activeNav={activeNav} onNavigate={setActiveNav} command={workspaceCommand} onCommandHandled={() => setWorkspaceCommand(null)} />}
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onSelect={handlePaletteSelect} modules={navigation.map((item) => item.label)} customers={customerData} records={recordData} commitments={commitmentData} />
      <RecallAssistant activePage={activeNav} />
    </div>
  )
}
