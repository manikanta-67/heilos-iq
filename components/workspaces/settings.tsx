'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { type RecordRow } from '@/lib/demo-data'
import { downloadCsv, downloadJson } from '@/lib/csv'
import { deriveWorkspaceMetrics, isNeedsReviewRecord, isResolvedStatus } from '@/lib/metrics'
import { formatCommitmentDue, getCommitmentDisplayStatus, getCommitmentTiming } from '@/lib/commitment-logic'

import { deriveRecordActivitySeries } from '@/lib/analytics'

import { ThemeSelector } from '@/components/theme-selector'

import { CloudWorkspacePanel } from '@/components/cloud-workspace-panel'

import { useDemoData } from '@/components/demo-data-provider'
import { AlertTriangle, Check, ChevronRight, Clock3, Download, MessageSquareText, ShieldCheck, Upload, X } from 'lucide-react'

import { type ModuleName, defaultPreferences, MetricStrip, DataTable, TrendBars, Timeline, Panel, ModuleToolbar } from './shared'

export function SettingsWorkspace() {
  const { customers, records, commitments, resetDemoData, exportSnapshot, importSnapshot } = useDemoData()
  const [section, setSection] = useState('Profile')
  const [saved, setSaved] = useState(false)
  const [preferences, setPreferences] = useState(defaultPreferences)
  const [profile, setProfile] = useState({ displayName: 'Manikanta', email: 'manikanta@heilos.example', timeZone: 'Asia/Kolkata' })
  const [photoName, setPhotoName] = useState('')
  const [notice, setNotice] = useState('')
  const [ready, setReady] = useState(false)
  const [resetPending, setResetPending] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)
  const sections = ['Profile', 'Organization', 'Team & roles', 'Permissions', 'Notifications', 'Appearance', 'AI preferences', 'Voice preferences', 'Integrations', 'Data management']

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('heilos-iq-settings-v1') ?? window.localStorage.getItem('heilos-recalliq-settings-v1')
      if (stored) {
        const parsed = JSON.parse(stored) as { preferences?: Record<string, boolean>; profile?: typeof profile }
        if (parsed.preferences && typeof parsed.preferences === 'object') setPreferences({ ...defaultPreferences, ...parsed.preferences })
        if (parsed.profile && typeof parsed.profile === 'object') setProfile({ ...profile, ...parsed.profile })
      }
    } catch {
      // Ignore invalid or unavailable browser-stored settings.
    } finally {
      setReady(true)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    try {
      window.localStorage.setItem('heilos-iq-settings-v1', JSON.stringify({ preferences, profile }))
    } catch {
      setNotice('Browser storage is unavailable; preferences will last only for this session.')
    }
  }, [preferences, profile, ready])

  function saveSettings() {
    try {
      window.localStorage.setItem('heilos-iq-settings-v1', JSON.stringify({ preferences, profile }))
      window.dispatchEvent(new CustomEvent('heilos-iq-profile-change', { detail: profile.displayName }))
      setSaved(true)
      setNotice('Settings saved in this browser for the local demonstration.')
    } catch {
      setNotice('Settings could not be saved to browser storage. They remain available until this page is closed.')
    }
  }

  function togglePreference(title: string) {
    setPreferences((current) => ({ ...current, [title]: !current[title] }))
    setSaved(false)
  }

  async function importWorkspaceFile(file: File | undefined) {
    if (!file) return
    if (file.size > 5_000_000) {
      setNotice('The selected JSON file exceeds the 5 MB import limit.')
      return
    }
    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      setNotice('Choose a HEILOS IQ JSON workspace snapshot.')
      return
    }
    setImportBusy(true)
    try {
      const result = importSnapshot(await file.text())
      if (!result.ok) {
        setNotice(`Import rejected: ${result.reason}`)
        setSaved(false)
      } else {
        setNotice(`Imported ${result.counts.customers} customers, ${result.counts.records} cases and ${result.counts.commitments} commitments into this browser.`)
        setSaved(true)
        setResetPending(false)
      }
    } catch {
      setNotice('The snapshot could not be read. Choose a valid JSON export and try again.')
      setSaved(false)
    } finally {
      setImportBusy(false)
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  return <div className="settings-layout"><nav className="settings-nav" aria-label="Settings sections">{sections.map((item) => <button key={item} type="button" className={section === item ? 'selected' : ''} onClick={() => { setSection(item); setNotice('') }}>{item}<ChevronRight size={13} /></button>)}</nav><div className="settings-content"><div className="workspace-card settings-card"><span className="eyebrow-small">{section === 'Integrations' ? 'CLOUD CONNECTION · AUTHENTICATED DATA' : 'WORKSPACE CONFIGURATION · LOCAL DEMO'}</span><h2>{section}</h2><p>{section === 'Profile' ? 'Manage the profile details shown in this browser preview.' : section === 'Appearance' ? 'Choose the visual environment used across every HEILOS IQ module.' : section === 'Integrations' ? 'Connect a real Neon Auth organisation and operate on tenant-scoped cloud records without mixing them with the local demonstration dataset.' : `Review ${section.toLowerCase()} preferences for the HEILOS IQ demonstration.`}
</p>{section === 'Integrations' ? <CloudWorkspacePanel /> : section === 'Appearance' ? <ThemeSelector variant="full" /> : section === 'Data management' ? <div className="data-management-panel"><div className="data-management-summary"><div><span>Customers</span><strong>{customers.length}</strong></div><div><span>Cases</span><strong>{records.length}</strong></div><div><span>Commitments</span><strong>{commitments.length}</strong></div></div><p className="workspace-note">This is a browser-local demonstration dataset. Export creates a JSON copy in your downloads folder; it is not a secure production backup and contains only the fictional records bundled with this preview.</p><div className="data-management-actions"><button className="workspace-primary" type="button" onClick={() => downloadJson(`heilos-iq-demo-snapshot-${new Date().toISOString().slice(0, 10)}.json`, { exportedAt: new Date().toISOString(), product: 'HEILOS IQ', mode: 'frontend-demo', ...exportSnapshot() })}><Download size={14} /> Export snapshot</button><button className="workspace-secondary" type="button" disabled={importBusy} onClick={() => importInputRef.current?.click()}><Upload size={14} /> {importBusy ? 'Importing…' : 'Import snapshot'}</button><input ref={importInputRef} className="sr-only" type="file" accept=".json,application/json" aria-label="Import HEILOS IQ JSON snapshot" onChange={(event) => { const file = event.currentTarget.files?.[0]; void importWorkspaceFile(file) }} /><button className="workspace-secondary" type="button" onClick={() => setResetPending((current) => !current)}><AlertTriangle size={14} /> Reset sample data</button></div><p className="workspace-note">Import accepts JSON snapshots exported by HEILOS IQ, validates the complete relationship graph, rejects duplicate and orphan records, then replaces this browser&apos;s demo data. It never uploads the file to a server.</p>{resetPending && <div className="reset-confirm-panel" role="alert"><strong>Restore the original sample records?</strong><p>This replaces customer, case and commitment edits stored in this browser. It does not affect a connected backend.</p><div><button type="button" className="workspace-secondary" onClick={() => setResetPending(false)}>Cancel</button><button type="button" className="workspace-primary" onClick={() => { resetDemoData(); setResetPending(false); setNotice('Original sample records restored in this browser.'); setSaved(true) }}>Confirm reset</button></div></div>}</div> : section === 'Profile' ? <><div className="profile-setting"><div className="profile-avatar large">{profile.displayName.charAt(0).toUpperCase() || 'M'}</div><div><strong>{profile.displayName}</strong><small>Support lead · {profile.email}</small></div><label className="workspace-secondary">Update photo<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setNotice('Choose a PNG, JPG or WEBP profile image under 5 MB. Preview upload is not connected.'); setPhotoName(''); return } setPhotoName(file.name); setNotice('Photo selected locally; no upload service is connected.') }} /></label></div>{photoName && <p className="workspace-note">Selected photo: {photoName}. Photo upload is not connected in this frontend-only preview.</p>}<div className="settings-fields"><label>Display name<input value={profile.displayName} required maxLength={80} onChange={(event) => { setProfile((current) => ({ ...current, displayName: event.target.value })); setSaved(false) }} /></label><label>Work email<input type="email" value={profile.email} required onChange={(event) => { setProfile((current) => ({ ...current, email: event.target.value })); setSaved(false) }} /></label><label>Role<input value="Support lead" readOnly /></label><label>Time zone<select value={profile.timeZone} onChange={(event) => { setProfile((current) => ({ ...current, timeZone: event.target.value })); setSaved(false) }}><option value="Asia/Kolkata">India Standard Time (UTC+05:30)</option><option value="UTC">UTC</option><option value="America/Los_Angeles">Pacific Time</option><option value="America/New_York">Eastern Time</option></select></label></div></> : <SettingsFields section={section} enabled={preferences} onToggle={togglePreference} onManage={(item) => setNotice(`${item} is a demonstration setting. Live administration requires a connected backend.`)} />}
<div className="settings-save"><span role="status">{notice || (saved ? 'Saved locally.' : 'Changes save automatically in this browser.')}</span><button className="workspace-primary" type="button" onClick={saveSettings}>{saved ? <><Check size={14} /> Saved</> : 'Save changes'}</button></div></div>{section !== 'Integrations' && <Panel title="Workspace settings" hint="HEILOS IQ · frontend demonstration"><div className="settings-summary"><div><span>Workspace identifier</span><strong>ws_heilos_iq_demo</strong></div><div><span>Demo persistence</span><strong>Browser localStorage</strong></div><div><span>Production data</span><strong>Separate cloud connection</strong></div></div></Panel>}</div></div>
}

function SettingsFields({ section, enabled, onToggle, onManage }: { section: string; enabled: Record<string, boolean>; onToggle: (title: string) => void; onManage: (title: string) => void }) {
  const rows: Array<[string, string]> = section === 'Team & roles' ? [['Support leads', '3 sample members · role management is not connected'], ['Case specialists', '18 sample members · assigned case access'], ['Reviewers', '6 sample members · evidence review access']] : section === 'Permissions' ? [['Customer records', 'Role-based access demonstration'], ['Evidence review', 'Reviewer approval demonstration'], ['Export workspace data', 'Admin permission demonstration']] : section === 'Notifications' ? [['Priority case alerts', 'In-app notification preference'], ['Commitment reminders', 'Reminder preference for due dates'], ['Weekly operations digest', 'Weekly summary preference']] : section === 'AI preferences' ? [['Response grounding', 'Prefer answers linked to sample records'], ['Confidence threshold', 'Surface lower-confidence answers'], ['Memory scope', 'Use customer and case context in local responses']] : section === 'Voice preferences' ? [['Transcription', 'Browser-supported speech recognition'], ['Speaker labels', 'Agent and customer labels in sample transcripts'], ['Audio retention', 'Sample preference only; no audio is stored']] : section === 'Integrations' ? [['CRM sync', 'Not connected · frontend preview'], ['Support inbox', 'Sample records only · no live inbox'], ['Voice provider', 'Future integration · not connected']] : section === 'Data management' ? [['Customer records', 'Local demonstration records in browser storage'], ['Evidence files', 'File preview only · no upload endpoint'], ['Export history', 'Exports are generated as local CSV files']] : [['Organization name', 'HEILOS Support'], ['Workspace domain', 'Not connected to a production domain'], ['Default time zone', 'Asia/Kolkata']]
  const toggleSections = ['Notifications', 'AI preferences', 'Voice preferences', 'Permissions']
  return <div className="settings-option-list">{rows.map(([title, detail]) => <div className="setting-row" key={title}><div><strong>{title}</strong><small>{detail}</small></div>{toggleSections.includes(section) ? <button type="button" role="switch" aria-label={title} aria-checked={enabled[title] ?? false} className={`switch ${enabled[title] ? 'on' : ''}`} onClick={() => onToggle(title)}><i /></button> : <button className="workspace-link" type="button" onClick={() => onManage(title)}>Details<ChevronRight size={13} /></button>}</div>)}</div>
}

export function GenericWorkspace({ name }: { name: ModuleName }) {
  const { customers: customerData, records: recordData, commitments: commitmentData } = useDemoData()
  const metrics = deriveWorkspaceMetrics(customerData, recordData, commitmentData)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All records')
  const [selected, setSelected] = useState<RecordRow | null>(null)
  const items = useMemo(() => filter === 'Needs attention' ? recordData.filter((item) => !isResolvedStatus(item.status) && (item.tone === 'copper' || isNeedsReviewRecord(item))) : recordData, [filter, recordData])
  const overdueRows = commitmentData.filter((item) => getCommitmentTiming(item) === 'overdue')
  const activityBuckets = deriveRecordActivitySeries(recordData, 30).buckets
  const activityValues = activityBuckets.map((bucket) => bucket.active + bucket.resolved)
  return <div className="workspace-stack"><MetricStrip items={[{ label: 'Open case records', value: String(metrics.openCases), change: 'Shared sample case data', icon: MessageSquareText, tone: 'sage' }, { label: 'Open commitments', value: String(metrics.openCommitments), change: 'Shared promise ledger', icon: Clock3, tone: 'brass' }, { label: 'Needs review', value: String(metrics.needsReview), change: 'Evidence and conflict flags', icon: ShieldCheck, tone: 'copper' }]} /><Panel title={`${name} overview`} hint="Current workload, recent movement and records that need attention"><div className="module-overview-grid"><div className="module-overview-number"><span>Records in scope</span><strong>{recordData.length}</strong><small>Across {customerData.length} sample customers</small></div><div className="module-overview-number"><span>Needs attention</span><strong>{metrics.needsReview}</strong><small>Review and evidence flags</small></div><div className="module-overview-number"><span>Open commitments</span><strong>{metrics.openCommitments}</strong><small>Shared sample ledger</small></div><div className="module-overview-trend"><span>30-day case activity</span><TrendBars compact values={activityValues} label="Case updates grouped into seven 30-day buckets" /><small>Based on saved update dates and current record status</small></div></div></Panel><Panel title={`${name} records`} hint="Search, filter and open a record to inspect its linked context"><ModuleToolbar search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} /><DataTable rows={items} query={search} onSelect={setSelected} />{selected && <div className="selected-record-detail"><div><span className="eyebrow-small">SELECTED RECORD · {selected.id}</span><strong>{selected.title}</strong><p>{selected.detail} · linked to {selected.customer} and owned by {selected.owner}.</p></div><button type="button" className="workspace-icon-button" aria-label="Close record details" onClick={() => setSelected(null)}><X size={15} /></button></div>}</Panel><div className="workspace-columns"><Panel title="Recent activity" hint="Changes and decisions recorded in this module"><Timeline entries={recordData.slice(0, 4).map((record) => ({ time: record.date, title: record.title, detail: `${record.id} · ${record.customer} · ${record.owner}`, tone: record.tone }))} /></Panel><Panel title="Review queue" hint="Work that benefits from a second look"><div className="review-queue-item"><AlertTriangle size={15} /><div><strong>{metrics.needsReview} records need review</strong><small>Evidence and conflict flags in the shared sample dataset</small></div><button className="workspace-link" type="button" onClick={() => setSelected(recordData.find(isNeedsReviewRecord) ?? recordData.find((record) => record.tone === 'copper' && !isResolvedStatus(record.status)) ?? recordData[0] ?? null)}>Review<ChevronRight size={13} /></button></div><div className="review-queue-item"><Clock3 size={15} /><div><strong>{metrics.overdueCommitments} customer commitments are overdue</strong><small>Open items from the shared promise ledger</small></div><button className="workspace-link" type="button" onClick={() => downloadCsv('heilos-iq-overdue-commitments-demo.csv', ['Commitment', 'Customer', 'Owner', 'Due', 'Status'], overdueRows.map((item) => [item.promise, item.customer, item.owner, formatCommitmentDue(item), getCommitmentDisplayStatus(item)]))}>Export overdue list<ChevronRight size={13} /></button></div></Panel></div></div>
}
