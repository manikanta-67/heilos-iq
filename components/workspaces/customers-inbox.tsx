'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { type RecordRow, type CustomerRecord, type CommitmentRecord } from '@/lib/demo-data'

import { getCustomerCaseCounts, getRecordProofLevel, isResolvedStatus } from '@/lib/metrics'
import { formatCommitmentDue, getCommitmentDisplayStatus, getCommitmentTone } from '@/lib/commitment-logic'

import { applyAttemptOutcomeToProof, closeCaseChanges, localReplyCaseChanges, reopenCaseChanges } from '@/lib/case-workflow'
import { createLocalId } from '@/lib/identifiers'
import { normalizeInboxThreadHistory, parseInboxThreadHistory, serializeInboxThreadHistory, type InboxThreadMessage } from '@/lib/inbox-history'

import type { WorkspaceCommand } from '@/components/command-palette'

import { buildCustomerContinuityBrief } from '@/lib/continuity-engine'

import { useDemoData } from '@/components/demo-data-provider'
import { Activity, AlertTriangle, ArrowLeft, BookOpenCheck, Clock3, Link2, MessageSquareText, MoreHorizontal, Paperclip, Plus, Search, Send, UsersRound, X } from 'lucide-react'

import { SectionTitle, Status, MetricStrip, TrendBars, Timeline, Panel, ModuleToolbar } from './shared'

function CustomerDetail({ customer, onBack, recordsData, commitmentsData, onSave }: { customer: CustomerRecord; onBack: () => void; recordsData: RecordRow[]; commitmentsData: CommitmentRecord[]; onSave: (changes: Partial<CustomerRecord>) => boolean }) {
  const customerRecords = recordsData.filter((record) => record.customer === customer.name)
  const customerCommitments = commitmentsData.filter((commitment) => commitment.customer === customer.name)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(customer.name)
  const [owner, setOwner] = useState(customer.owner)
  const [tier, setTier] = useState(customer.tier)
  const [health, setHealth] = useState(customer.health)
  const [email, setEmail] = useState(customer.email ?? '')
  const [phone, setPhone] = useState(customer.phone ?? '')
  const [formError, setFormError] = useState('')

  function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) {
      setFormError('Enter a customer name before saving.')
      return
    }
    if (!owner.trim()) {
      setFormError('Enter a relationship owner before saving.')
      return
    }
    const tone = health === 'Stable' ? 'sage' : ['At risk', 'Attention'].includes(health) ? 'copper' : 'brass'
    const saved = onSave({ name: name.trim(), owner: owner.trim(), tier, health, tone, email: email.trim(), phone: phone.trim() })
    if (!saved) {
      setFormError('That customer name is already in use or the profile could not be updated.')
      return
    }
    setEditing(false)
    setFormError('')
  }

  return <div className="customer-detail">
    <button className="workspace-secondary customer-back" type="button" onClick={onBack}><ArrowLeft size={14} /> All customers</button>
    <section className="workspace-card customer-profile-card">
      <div className="customer-profile-heading">
        <div className="customer-profile-identity"><div className="customer-profile-initials">{customer.initials}</div><div><span className="eyebrow-small">{customer.tier.toUpperCase()} ACCOUNT</span><h2>{customer.name}</h2><p>Relationship owner · {customer.owner}</p></div></div>
        <div className="customer-profile-actions"><Status tone={customer.tone}>{customer.health}</Status><button className="workspace-secondary" type="button" onClick={() => { setName(customer.name); setOwner(customer.owner); setTier(customer.tier); setHealth(customer.health); setEmail(customer.email ?? ''); setPhone(customer.phone ?? ''); setFormError(''); setEditing(true) }}>Edit customer</button></div>
      </div>
      <div className="customer-contact-row"><span>Contact</span>{customer.email ? <a href={`mailto:${customer.email}`}>{customer.email}</a> : <small>Email not supplied</small>}{customer.phone ? <a href={`tel:${customer.phone.replace(/[^+0-9]/g, '')}`}>{customer.phone}</a> : <small>Phone not supplied</small>}</div>
      <div className="customer-profile-facts"><div><span>Open cases</span><strong>{customerRecords.filter((record) => !isResolvedStatus(record.status)).length}</strong></div><div><span>Resolved cases</span><strong>{customerRecords.filter((record) => isResolvedStatus(record.status)).length}</strong></div><div><span>Last activity</span><strong>{customer.last}</strong></div></div>
    </section>
    <div className="workspace-columns customer-detail-columns">
      <Panel title="Cases & resolutions" hint={`${customerRecords.length} linked records`}>
        {customerRecords.length ? customerRecords.map((record) => <article className="customer-linked-record" key={record.id}><div><span className="record-type">{record.id} · {record.date}</span><strong>{record.title}</strong><p>{record.detail}</p><small>Owner {record.owner}</small></div><Status tone={record.tone}>{record.status}</Status></article>) : <p className="customer-detail-empty">No cases are linked to this account yet.</p>}
      </Panel>
      <Panel title="Commitments" hint={`${customerCommitments.length} tracked promises`}>
        {customerCommitments.length ? customerCommitments.map((commitment) => <article className="customer-linked-record" key={commitment.promise}><div><span className="record-type">DUE {commitment.due.toUpperCase()}</span><strong>{commitment.promise}</strong><small>Owner {commitment.owner}</small></div><Status tone={commitment.tone}>{commitment.status}</Status></article>) : <p className="customer-detail-empty">No commitments are linked to this account.</p>}
      </Panel>
    </div>
    <Panel title="Relationship activity" hint={`Recent support activity for ${customer.name}`}>
      {customerRecords.length ? <Timeline entries={customerRecords.map((record) => ({ time: record.date, title: record.title, detail: record.detail, tone: record.tone }))} /> : <p className="customer-detail-empty">New activity will appear here as the relationship develops.</p>}
    </Panel>
    {editing && <div className="workspace-modal-scrim" role="presentation"><form className="workspace-modal" onSubmit={saveCustomer} aria-labelledby="edit-customer-title">
      <div className="workspace-modal-head"><div><span className="eyebrow-small">CUSTOMER DIRECTORY</span><h3 id="edit-customer-title">Edit customer</h3></div><button type="button" className="workspace-icon-button" aria-label="Close customer editor" onClick={() => setEditing(false)}><X size={15} /></button></div>
      <p className="workspace-modal-description">Renaming updates the linked cases and commitments in this local workspace. Historical activity entries retain the name recorded at the time.</p>
      <label>Customer or organization name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required /></label>
      <label>Relationship owner<input value={owner} onChange={(event) => setOwner(event.target.value)} maxLength={80} required /></label>
      <label>Customer segment<select value={tier} onChange={(event) => setTier(event.target.value)}><option>Growth</option><option>Strategic</option><option>Enterprise</option></select></label>
      <label>Relationship health<select value={health} onChange={(event) => setHealth(event.target.value)}><option>Stable</option><option>Attention</option><option>At risk</option><option>Review</option></select></label>
      <label>Contact email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={160} /></label><label>Contact phone<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} /></label>
      {formError && <p className="workspace-form-error" role="alert">{formError}</p>}
      <div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="workspace-primary">Save customer</button></div>
    </form></div>}
  </div>
}
export function CustomersWorkspace({ command, onCommandHandled }: { command?: WorkspaceCommand | null | undefined; onCommandHandled?: (() => void) | undefined }) {
  const { customers: customerData, records: recordData, commitments: commitmentData, addCustomer, updateCustomer } = useDemoData()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All customers')
  const [selectedCustomerName, setSelectedCustomerName] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createError, setCreateError] = useState('')
  const [newCustomer, setNewCustomer] = useState({ name: '', owner: '', email: '', phone: '', tier: 'Growth', health: 'Stable' })
  useEffect(() => {
    if (command?.kind !== 'customer') return
    if (customerData.some((item) => item.name === command.name)) setSelectedCustomerName(command.name)
    onCommandHandled?.()
  }, [command, customerData, onCommandHandled])
  const selectedCustomer = selectedCustomerName ? customerData.find((item) => item.name === selectedCustomerName) ?? null : null
  const shown = customerData.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()) && (filter === 'All customers' || item.health === filter))

  function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newCustomer.name.trim()
    const owner = newCustomer.owner.trim()
    if (!name || !owner) {
      setCreateError('Enter a customer name and a relationship owner.')
      return
    }
    if (customerData.some((item) => item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setCreateError('A customer with this name already exists. Open the existing profile instead.')
      return
    }
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('').slice(0, 2)
    const customer: CustomerRecord = {
      name,
      initials: initials || 'CU',
      tier: newCustomer.tier,
      cases: '0 open · 0 resolved',
      health: newCustomer.health,
      tone: newCustomer.health === 'Stable' ? 'sage' : newCustomer.health === 'At risk' ? 'copper' : 'brass',
      last: 'Just added',
      owner,
      ...(newCustomer.email.trim() ? { email: newCustomer.email.trim() } : {}),
      ...(newCustomer.phone.trim() ? { phone: newCustomer.phone.trim() } : {}),
    }
    if (!addCustomer(customer)) {
      setCreateError('This customer could not be saved. Check whether the name already exists and try again.')
      return
    }
    setCreateOpen(false)
    setCreateError('')
    setNewCustomer({ name: '', owner: '', email: '', phone: '', tier: 'Growth', health: 'Stable' })
    setSelectedCustomerName(name)
  }

  if (selectedCustomer) return <CustomerDetail
    customer={selectedCustomer}
    recordsData={recordData}
    commitmentsData={commitmentData}
    onBack={() => setSelectedCustomerName(null)}
    onSave={(changes) => {
      const saved = updateCustomer(selectedCustomer.name, changes)
      if (saved && changes.name) setSelectedCustomerName(changes.name.trim())
      return saved
    }}
  />

  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Sample customers', value: String(customerData.length), change: 'Shared customer directory', icon: UsersRound, tone: 'sage' },
      { label: 'At-risk relationships', value: String(customerData.filter((customer) => ['Attention', 'At risk', 'Review'].includes(customer.health)).length), change: 'Needs owner attention', icon: AlertTriangle, tone: 'copper' },
      { label: 'Linked case records', value: String(recordData.length), change: 'Across sample customers', icon: Activity, tone: 'brass' },
    ]} />
    <Panel title="Customer overview" hint="Relationship health, ownership and active support load">
      <div className="workspace-columns overview-columns">
        <div className="customer-overview-callout"><span className="eyebrow-small">SAMPLE PORTFOLIO HEALTH</span><strong>{customerData.length ? Math.round(customerData.filter((customer) => customer.health === 'Stable').length / customerData.length * 100) : 0}%</strong><p>of listed sample customer relationships are marked stable.</p><TrendBars compact values={customerData.map((customer) => getCustomerCaseCounts(customer.name, recordData).total)} label="Linked cases by customer account" /><div className="callout-foot"><span><UsersRound size={14} /> Current sample</span><small>not a period-over-period comparison</small></div></div>
        <div className="customer-health-list">{customerData.map((item) => <div className="customer-health-row" key={item.name}><div className="customer-initials">{item.initials}</div><div className="customer-health-copy"><strong>{item.name}</strong><span>{item.tier} · {item.cases}</span></div><Status tone={item.tone}>{item.health}</Status></div>)}</div>
      </div>
    </Panel>
    <Panel title="Customer directory" hint="Account activity, support load and relationship owner" action="Add customer" onAction={() => { setCreateError(''); setCreateOpen(true) }}>
      <ModuleToolbar search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} filters={['All customers', 'Attention', 'At risk', 'Stable', 'Review']} />
      <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>CUSTOMER</th><th>SEGMENT</th><th>OPEN / RESOLVED</th><th>HEALTH</th><th>LAST ACTIVITY</th></tr></thead><tbody>
        {shown.map((item) => <tr key={item.name}><td><button className="customer-directory-open" type="button" onClick={() => setSelectedCustomerName(item.name)}><strong>{item.name}</strong><small>Relationship owner · {item.owner}</small></button></td><td>{item.tier}</td><td>{item.cases}</td><td><Status tone={item.tone}>{item.health}</Status></td><td>{item.last}</td></tr>)}
        {shown.length === 0 && <tr><td colSpan={5} className="workspace-empty">No customers match the selected filters.</td></tr>}
      </tbody></table></div>
    </Panel>
    <div className="workspace-columns">
      <Panel title="Interaction timeline" hint="Recent records linked to the first customer in the sample portfolio"><Timeline entries={(recordData.filter((record) => record.customer === customerData[0]?.name).slice(0, 4)).map((record) => ({ time: record.date, title: record.title, detail: `${record.id} · ${record.status} · ${record.owner}`, tone: record.tone }))} /></Panel>
      <Panel title="Associated cases & commitments" hint="Connected records for the first listed customer"><div className="connected-record-list">
        {recordData.filter((record) => record.customer === customerData[0]?.name).map((record) => <div className="connected-record" key={record.id}><span className="record-type">CASE {record.id}</span><strong>{record.title}</strong><small>Owner {record.owner} · proof level {getRecordProofLevel(record)}</small><Status tone={record.tone}>{record.status}</Status></div>)}
        {commitmentData.filter((item) => item.customer === customerData[0]?.name).map((item) => <div className="connected-record" key={item.promise}><span className="record-type">COMMITMENT · {formatCommitmentDue(item).toUpperCase()}</span><strong>{item.promise}</strong><small>Owner {item.owner}</small><Status tone={getCommitmentTone(item)}>{getCommitmentDisplayStatus(item)}</Status></div>)}
        {!customerData[0] && <p className="workspace-note">Add a customer to build linked records.</p>}
      </div></Panel>
    </div>
    {createOpen && <div className="workspace-modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false) }}><form className="workspace-modal" onSubmit={createCustomer} aria-labelledby="create-customer-title">
      <div className="workspace-modal-head"><div><span className="eyebrow-small">CUSTOMER DIRECTORY</span><h3 id="create-customer-title">Create customer profile</h3></div><button type="button" className="workspace-icon-button" aria-label="Close customer creation" onClick={() => setCreateOpen(false)}><X size={15} /></button></div>
      <p className="workspace-modal-description">Add a fictional customer to the shared local workspace. The profile will be available to the case and commitment modules.</p>
      <label>Customer or organization name<input autoFocus value={newCustomer.name} onChange={(event) => setNewCustomer((current) => ({ ...current, name: event.target.value }))} maxLength={120} required /></label>
      <label>Relationship owner<input value={newCustomer.owner} onChange={(event) => setNewCustomer((current) => ({ ...current, owner: event.target.value }))} maxLength={120} required /></label>
      <div className="workspace-form-grid"><label>Segment<select value={newCustomer.tier} onChange={(event) => setNewCustomer((current) => ({ ...current, tier: event.target.value }))}><option>Growth</option><option>Strategic</option><option>Enterprise</option></select></label><label>Health<select value={newCustomer.health} onChange={(event) => setNewCustomer((current) => ({ ...current, health: event.target.value }))}><option>Stable</option><option>Attention</option><option>At risk</option><option>Review</option></select></label></div>
      <label>Contact email<input type="email" value={newCustomer.email} onChange={(event) => setNewCustomer((current) => ({ ...current, email: event.target.value }))} maxLength={254} /></label>
      <label>Contact phone<input type="tel" value={newCustomer.phone} onChange={(event) => setNewCustomer((current) => ({ ...current, phone: event.target.value }))} maxLength={40} /></label>
      {createError && <p className="workspace-form-error" role="alert">{createError}</p>}
      <div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => setCreateOpen(false)}>Cancel</button><button type="submit" className="workspace-primary"><Plus size={14} /> Create customer</button></div>
    </form></div>}
  </div>
}

export function InboxWorkspace({ command, onCommandHandled, onNavigate }: { command?: WorkspaceCommand | null | undefined; onCommandHandled?: (() => void) | undefined; onNavigate: (module: string) => void }) {
  const { customers, records: recordData, commitments, addRecord, updateRecord, recordActivity } = useDemoData()
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState(recordData[0]?.id ?? '')
  const [draft, setDraft] = useState('')
  const [attachmentName, setAttachmentName] = useState('')
  const [attachmentError, setAttachmentError] = useState('')
  const [attemptAction, setAttemptAction] = useState('')
  const [attemptActor, setAttemptActor] = useState('Workspace operator')
  const [attemptOutcome, setAttemptOutcome] = useState<'attempted' | 'failed' | 'unverified'>('attempted')
  const [attemptDetail, setAttemptDetail] = useState('')
  const [attemptEvidence, setAttemptEvidence] = useState('')
  const [attemptError, setAttemptError] = useState('')
  const [messageHistory, setMessageHistory] = useState<Record<string, InboxThreadMessage[]>>({})
  const [historyReady, setHistoryReady] = useState(false)
  const [createCaseOpen, setCreateCaseOpen] = useState(false)
  const [createCaseError, setCreateCaseError] = useState('')
  const [newCase, setNewCase] = useState({ title: '', customer: customers[0]?.name ?? '', detail: '', owner: 'Unassigned' })
  const activeRecord = recordData.find((record) => record.id === activeId) ?? recordData[0]

  useEffect(() => {
    try {
      setMessageHistory(parseInboxThreadHistory(window.localStorage.getItem('heilos-iq-inbox-demo-history-v1')))
    } catch {
      // An unavailable local conversation cache does not block the inbox.
    } finally {
      setHistoryReady(true)
    }
  }, [])

  useEffect(() => {
    if (!historyReady) return
    try { window.localStorage.setItem('heilos-iq-inbox-demo-history-v1', serializeInboxThreadHistory(messageHistory)) } catch { /* Keep the active thread in memory. */ }
  }, [messageHistory, historyReady])

  useEffect(() => {
    if (activeId && recordData.some((record) => record.id === activeId)) return
    setActiveId(recordData[0]?.id ?? '')
  }, [recordData, activeId])

  useEffect(() => {
    if (command?.kind !== 'case') return
    if (recordData.some((record) => record.id === command.id)) {
      setActiveId(command.id)
      setSearch('')
    }
    onCommandHandled?.()
  }, [command, recordData, onCommandHandled])

  function createCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = newCase.title.trim()
    const detail = newCase.detail.trim()
    const customer = customers.find((item) => item.name === newCase.customer)
    const owner = newCase.owner.trim()
    if (!customer) {
      setCreateCaseError('Create a customer profile before opening a case.')
      return
    }
    if (!title || !detail || !owner) {
      setCreateCaseError('Complete the case title, description and owner.')
      return
    }
    const id = createLocalId('HI')
    const created = addRecord({
      id,
      title,
      customer: customer.name,
      detail,
      owner,
      status: 'Needs triage',
      tone: 'copper',
      date: 'Just now',
      updatedAt: new Date().toISOString(),
      proofLevel: 0,
      resolutionProofStatus: 'suggested',
      sources: [],
    })
    if (!created) {
      setCreateCaseError('The case could not be saved because its customer reference is no longer available. Refresh the customer list and retry.')
      return
    }
    setActiveId(id)
    setCreateCaseOpen(false)
    setCreateCaseError('')
    setNewCase({ title: '', customer: customer.name, detail: '', owner: 'Unassigned' })
  }

  const createCaseModal = createCaseOpen ? <div className="workspace-modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateCaseOpen(false) }}><form className="workspace-modal" onSubmit={createCase} aria-labelledby="create-case-title">
    <div className="workspace-modal-head"><div><span className="eyebrow-small">SUPPORT INBOX</span><h3 id="create-case-title">Create a case</h3></div><button type="button" className="workspace-icon-button" aria-label="Close case creation" onClick={() => setCreateCaseOpen(false)}><X size={15} /></button></div>
    <p className="workspace-modal-description">Create a local case record linked to the customer, owner and continuity dataset.</p>
    <label>Case title<input autoFocus value={newCase.title} onChange={(event) => setNewCase((current) => ({ ...current, title: event.target.value }))} maxLength={180} required /></label>
    <label>Customer<select value={newCase.customer} onChange={(event) => setNewCase((current) => ({ ...current, customer: event.target.value }))} required>{customers.map((customer) => <option key={customer.name} value={customer.name}>{customer.name}</option>)}</select></label>
    <label>Case description<textarea value={newCase.detail} onChange={(event) => setNewCase((current) => ({ ...current, detail: event.target.value }))} maxLength={1_500} rows={4} required /></label>
    <label>Responsible owner<select value={newCase.owner} onChange={(event) => setNewCase((current) => ({ ...current, owner: event.target.value }))}><option>Unassigned</option>{Array.from(new Set(recordData.map((record) => record.owner).filter((owner) => owner.trim() && owner !== 'Unassigned'))).map((owner) => <option key={owner}>{owner}</option>)}</select></label>
    {createCaseError && <p className="workspace-form-error" role="alert">{createCaseError}</p>}
    <div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => setCreateCaseOpen(false)}>Cancel</button><button type="submit" className="workspace-primary" disabled={customers.length === 0}><Plus size={14} /> Create case</button></div>
    {customers.length === 0 && <p className="workspace-note">No customer profile exists. Add a customer in the Customers module first.</p>}
  </form></div> : null

  if (!activeRecord) return <div className="workspace-stack"><Panel title="Case conversations" hint="There are no cases in the shared sample workspace." action="Create case" onAction={() => { setCreateCaseError(''); setCreateCaseOpen(true) }}><div className="workspace-empty-state"><MessageSquareText size={22} /><strong>No case conversations yet</strong><p>Create a customer case to start a local demonstration thread.</p></div></Panel>{createCaseModal}</div>

  const currentCase = activeRecord
  const linkedCustomer = customers.find((customer) => customer.name === currentCase.customer)
  const employeeOptions = Array.from(new Set(recordData.map((record) => record.owner).filter((owner) => owner.trim() && owner !== 'Unassigned')))
  const linkedCommitments = commitments.filter((item) => item.customer === currentCase.customer)
  const relatedCases = recordData.filter((record) => record.customer === currentCase.customer)
  const continuityBrief = buildCustomerContinuityBrief({ customerName: currentCase.customer, customers, records: recordData, commitments })
  function openContinuitySource(sourceRef: string) {
    const caseId = sourceRef.startsWith('case:') ? sourceRef.slice(5) : sourceRef
    if (recordData.some((record) => record.id === caseId)) {
      setActiveId(caseId)
      setSearch('')
      return
    }
    onNavigate('Promise ledger')
  }
  const thread = messageHistory[currentCase.id] ?? [
    { id: `${currentCase.id}-m1`, role: 'customer' as const, author: 'Customer', time: currentCase.date, text: `I’m following up about “${currentCase.title}”. Could you share the latest status and what happens next?` },
    { id: `${currentCase.id}-m2`, role: 'agent' as const, author: currentCase.owner, time: 'Sample response', text: 'I’m reviewing the linked case details and any supporting evidence before confirming the next update.' },
  ]

  function sendReply() {
    const message = draft.trim()
    if (!message && !attachmentName) return
    const now = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())
    const content = attachmentName ? `${message || 'Evidence attached.'}\n[Local demo attachment: ${attachmentName} · not uploaded]` : message
    const localReply: InboxThreadMessage = { id: createLocalId('MSG'), role: 'agent', author: 'You', time: now, text: content }
    setMessageHistory((current) => {
      const next = { ...current }
      delete next[currentCase.id]
      next[currentCase.id] = [...(current[currentCase.id] ?? thread), localReply].slice(-40)
      return normalizeInboxThreadHistory(next)
    })
    recordActivity('Local reply added', 'Case', currentCase.id, 'A demonstration reply was added to this browser-only thread; it was not sent to a customer.', 'info')
    setDraft('')
    setAttachmentName('')
    setAttachmentError('')
    // Reopening a case must not erase evidence already attached to its history.
    updateRecord(currentCase.id, { ...localReplyCaseChanges(currentCase), date: 'Just now' })
  }

  function toggleCaseStatus() {
    const isClosed = isResolvedStatus(currentCase.status)
    updateRecord(currentCase.id, isClosed ? reopenCaseChanges() : closeCaseChanges(currentCase))
  }

  function recordTroubleshootingAttempt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const action = attemptAction.trim()
    const detail = attemptDetail.trim()
    const actor = attemptActor.trim()
    if (!action || !detail || !actor) {
      setAttemptError('Enter who recorded this attempt, the action performed and its observed outcome.')
      return
    }
    const at = new Date().toISOString()
    const evidenceRefs = attemptEvidence.split(/\r?\n|;/).map((item) => item.trim()).filter(Boolean).slice(0, 10)
    const nextAttempt = {
      id: createLocalId('ATT'), at, actor, action, outcome: attemptOutcome, detail,
      ...(evidenceRefs.length ? { evidenceRefs } : {}),
    }
    const proofTransition = applyAttemptOutcomeToProof(currentCase, attemptOutcome)
    if (!proofTransition.ok) {
      setAttemptError(proofTransition.reason)
      return
    }
    const saved = updateRecord(currentCase.id, {
      attempts: [...(currentCase.attempts ?? []), nextAttempt].slice(-100),
      ...proofTransition.changes,
      date: 'Just now',
    })
    if (!saved) {
      setAttemptError('The attempt was rejected by local record validation. Check the recorder attribution and attempt details, then retry.')
      return
    }
    recordActivity('Troubleshooting attempt recorded', 'Case', currentCase.id, `${action} · outcome ${attemptOutcome} · recorded by ${actor}.`, attemptOutcome === 'failed' ? 'attention' : 'info')
    setAttemptAction('')
    setAttemptDetail('')
    setAttemptEvidence('')
    setAttemptOutcome('attempted')
    setAttemptError('')
  }

  function handleEvidenceFile(file?: File) {
    if (!file) return
    const allowed = new Set(['application/pdf', 'text/csv', 'text/plain', 'image/png', 'image/jpeg', 'image/webp'])
    if (!allowed.has(file.type)) { setAttachmentError('Choose a PDF, CSV, TXT, PNG, JPG or WEBP file.'); setAttachmentName(''); return }
    if (file.size > 10 * 1024 * 1024) { setAttachmentError('The file exceeds the 10 MB demo limit.'); setAttachmentName(''); return }
    setAttachmentError('')
    setAttachmentName(file.name)
  }

  return <div className="inbox-layout">
    <aside className="inbox-list workspace-card">
      <SectionTitle title="Case conversations" hint={`${recordData.length} shared case records · local threads`} action="New case" onAction={() => { setCreateCaseError(''); setCreateCaseOpen(true) }} />
      <label className="inbox-search"><Search size={14} /><input aria-label="Search conversations" placeholder="Search conversations" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      {recordData.filter((row) => `${row.customer} ${row.title} ${row.id} ${row.owner}`.toLowerCase().includes(search.toLowerCase())).map((row) => <button type="button" key={row.id} className={`inbox-item ${currentCase.id === row.id ? 'active' : ''}`} onClick={() => { setActiveId(row.id); setDraft(''); setAttachmentName(''); setAttachmentError('') }}>
        <div className="inbox-item-head"><strong>{row.customer}</strong><time>{row.date.split(',')[0]}</time></div><span>{row.title}</span><small>{row.id} · {row.owner}</small><Status tone={row.tone}>{row.status}</Status>
      </button>)}
      {recordData.length === 0 && <p className="workspace-note">No case records are available.</p>}
    </aside>
    <section className="inbox-thread workspace-card">
      <div className="thread-heading"><div><span className="eyebrow-small">{currentCase.id} · LOCAL DEMO THREAD</span><h2>{currentCase.customer}</h2><p>{currentCase.title}</p></div><div className="thread-heading-actions"><label className="thread-owner-control">Assigned to<select value={currentCase.owner} onChange={(event) => updateRecord(currentCase.id, { owner: event.target.value })}>{Array.from(new Set([currentCase.owner, ...employeeOptions, 'Unassigned'])).filter(Boolean).map((ownerName) => <option key={ownerName} value={ownerName}>{ownerName}</option>)}</select></label><button className="workspace-icon-button" type="button" aria-label={isResolvedStatus(currentCase.status) ? 'Reopen case' : 'Close case'} title={isResolvedStatus(currentCase.status) ? 'Reopen case' : 'Close case'} onClick={toggleCaseStatus}><MoreHorizontal size={17} /></button></div></div>
      <div className="thread-context"><span><UsersRound size={13} /> {linkedCustomer?.tier ?? 'Customer'} account</span><span><Clock3 size={13} /> {relatedCases.length} linked case records</span><span><BookOpenCheck size={13} /> {linkedCommitments.length} linked promises</span></div>
      <div className="thread-messages" aria-live="polite">{thread.map((message) => <div className={`thread-message ${message.role === 'customer' ? 'customer-message' : 'agent-message'}`} key={message.id}><small>{message.author} · {message.time}</small><p>{message.text}</p></div>)}</div>
      <div className="thread-compose"><label htmlFor="inbox-reply">Add a local reply for {currentCase.customer}</label><textarea id="inbox-reply" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={8_000} placeholder="Write a demonstration response..." /><div><label className="workspace-link evidence-attach-label"><input className="sr-only" type="file" accept=".pdf,.csv,.txt,.png,.jpg,.jpeg,.webp" onChange={(event) => handleEvidenceFile(event.target.files?.[0])} /><Paperclip size={14} /> Attach preview</label><button className="workspace-primary" type="button" disabled={!draft.trim() && !attachmentName} onClick={sendReply}><Send size={14} /> Add demo reply</button></div>{attachmentName && <p className="workspace-note">Selected: {attachmentName} · local preview only, not uploaded. <button type="button" className="workspace-link" onClick={() => setAttachmentName('')}>Remove</button></p>}{attachmentError && <p className="workspace-form-error" role="alert">{attachmentError}</p>}<p className="workspace-note">Replies and thread history are stored in this browser only. Nothing is sent to a real customer.</p></div>
    </section>
    <aside className="inbox-context">
      <Panel title="Evidence-backed continuity brief" hint={`${continuityBrief.sourceCount} linked local source records · not a live provider result`}>
        <div className="continuity-brief-summary">
          <span className="eyebrow-small">CURRENT ISSUE</span>
          <strong>{currentCase.title}</strong>
          <p>{currentCase.detail}</p>
          <small>Source · Case {currentCase.id}</small>
        </div>
        {continuityBrief.outstandingCommitments.length > 0 && <div className="continuity-brief-section">
          <span className="eyebrow-small">OUTSTANDING COMMITMENTS</span>
          {continuityBrief.outstandingCommitments.slice(0, 3).map((item) => <article className="continuity-brief-item" key={item.id}>
            <strong>{item.label}</strong><p>{item.statement}</p><small>Source · {item.sourceLabel}</small><button className="workspace-link" type="button" onClick={() => openContinuitySource(item.sourceRef)}><Link2 size={12} /> Open Promise Ledger</button><Status tone={item.timing === 'overdue' ? 'copper' : 'brass'}>{item.timing === 'overdue' ? 'Overdue' : item.timing === 'unscheduled' ? 'No usable deadline' : item.timing}</Status>
          </article>)}
        </div>}
        {continuityBrief.currentIssues.filter((item) => item.sourceRef !== currentCase.id).length > 0 && <div className="continuity-brief-section">
          <span className="eyebrow-small">OTHER OPEN ISSUES</span>
          {continuityBrief.currentIssues.filter((item) => item.sourceRef !== currentCase.id).slice(0, 3).map((item) => <article className="continuity-brief-item" key={item.id}><strong>{item.label}</strong><p>{item.statement}</p><small>Source · {item.sourceLabel}</small><button className="workspace-link" type="button" onClick={() => openContinuitySource(item.sourceRef)}><Link2 size={12} /> Open source case</button></article>)}
        </div>}
        {continuityBrief.verifiedOutcomes.length > 0 && <div className="continuity-brief-section">
          <span className="eyebrow-small">VERIFIED OUTCOMES</span>
          {continuityBrief.verifiedOutcomes.slice(0, 2).map((item) => <article className="continuity-brief-item" key={item.id}><strong>{item.label}</strong><p>{item.statement}</p><small>Source · {item.sourceLabel}</small><button className="workspace-link" type="button" onClick={() => openContinuitySource(item.sourceRef)}><Link2 size={12} /> Open source case</button></article>)}
        </div>}
        {continuityBrief.historicalContext.length > 0 && <div className="continuity-brief-section">
          <span className="eyebrow-small">HISTORICAL CASE CONTEXT</span>
          {continuityBrief.historicalContext.slice(0, 3).map((item) => <article className="continuity-brief-item" key={item.id}><strong>{item.label}</strong><p>{item.statement}</p><small>Source · {item.sourceLabel}</small><button className="workspace-link" type="button" onClick={() => openContinuitySource(item.sourceRef)}><Link2 size={12} /> Open source case</button></article>)}
        </div>}
        {continuityBrief.contradictions.length > 0 && <div className="continuity-brief-section">
          <span className="eyebrow-small">CONFLICTS TO REVIEW</span>
          {continuityBrief.contradictions.map((item) => <article className="continuity-brief-item" key={item.id}><strong>{item.label}</strong><p>{item.statement}</p><small>Source · {item.sourceLabel}</small><button className="workspace-link" type="button" onClick={() => openContinuitySource(item.sourceRef)}><Link2 size={12} /> Open source case</button><Status tone="copper">Human review required</Status></article>)}
        </div>}
        {continuityBrief.previousAttempts.available && <div className="continuity-brief-section">
          <span className="eyebrow-small">PREVIOUS TROUBLESHOOTING ATTEMPTS</span>
          {continuityBrief.previousAttempts.items.slice(0, 4).map((attempt) => <article className="continuity-brief-item" key={attempt.id}>
            <strong>{attempt.action}</strong>
            <p>{attempt.detail}</p>
            <small>{attempt.caseId} · {attempt.actor} · {new Date(attempt.at).toLocaleString()} · {attempt.evidenceRefs.length} evidence reference(s)</small>
            <Status tone={attempt.outcome === 'failed' ? 'copper' : attempt.outcome === 'unverified' ? 'brass' : 'neutral'}>{attempt.outcome}</Status>
          </article>)}
        </div>}
        {continuityBrief.risks.length > 0 && <div className="continuity-brief-section">
          <span className="eyebrow-small">EXPLAINABLE RISKS</span>
          {continuityBrief.risks.slice(0, 3).map((item) => <article className="continuity-brief-item" key={item.id}><strong>{item.rule}</strong><p>{item.reason}</p><small>Suggested action · {item.suggestedAction}</small>{item.sourceRefs.map((sourceRef) => <button className="workspace-link" type="button" key={sourceRef} onClick={() => openContinuitySource(sourceRef)}><Link2 size={12} /> Inspect {sourceRef}</button>)}</article>)}
        </div>}
        <div className="continuity-brief-recommendation"><span className="eyebrow-small">RECOMMENDED NEXT ACTION</span><p>{continuityBrief.recommendedNextAction}</p></div>
        <details className="continuity-brief-unknowns"><summary>Information not available ({continuityBrief.missingInformation.length})</summary><ul>{continuityBrief.missingInformation.map((item) => <li key={item}>{item}</li>)}</ul><p>{continuityBrief.previousAttempts.explanation}</p></details>
      </Panel>
      <Panel title="Record troubleshooting attempt" hint="Append a structured case event with self-entered demo attribution, outcome and optional evidence references">
        <form className="attempt-entry-form" onSubmit={recordTroubleshootingAttempt}>
          <label>Recorded by (demo attribution)<input value={attemptActor} onChange={(event) => setAttemptActor(event.target.value)} maxLength={120} placeholder="Enter the person recording the attempt" required /></label>
          <label>Action performed<input value={attemptAction} onChange={(event) => setAttemptAction(event.target.value)} maxLength={240} placeholder="e.g. Requested carrier acceptance scan" required /></label>
          <label>Observed outcome<select value={attemptOutcome} onChange={(event) => setAttemptOutcome(event.target.value as 'attempted' | 'failed' | 'unverified')}><option value="attempted">Attempted · result pending</option><option value="failed">Failed · did not resolve</option><option value="unverified">Unverified · result not independently confirmed</option></select></label>
          <label>What happened?<textarea value={attemptDetail} onChange={(event) => setAttemptDetail(event.target.value)} maxLength={1_000} rows={3} placeholder="Record the observed result. Do not infer a carrier event or customer outcome." required /></label>
          <label>Evidence references <span className="workspace-note">Optional · one per line or separated by semicolons</span><textarea value={attemptEvidence} onChange={(event) => setAttemptEvidence(event.target.value)} maxLength={1_500} rows={2} placeholder="Carrier lookup · EVT-123" /></label>
          {attemptError && <p className="workspace-form-error" role="alert">{attemptError}</p>}
          <button className="workspace-primary" type="submit"><Plus size={13} /> Save case attempt</button>
          <p className="workspace-note">The recorder name is self-entered demo attribution, not a verified login identity. This is saved only to this browser's local case record; production must derive the actor from the authenticated server session.</p>
        </form>
      </Panel>
      <Panel title="Customer context" hint={`${currentCase.customer} · shared customer profile`}><div className="context-detail"><span>Relationship health</span><Status tone={linkedCustomer?.tone ?? 'neutral'}>{linkedCustomer?.health ?? 'No profile'}</Status></div><div className="context-detail"><span>Open cases</span><strong>{relatedCases.filter((record) => !isResolvedStatus(record.status)).length}</strong></div><div className="context-detail"><span>Customer owner</span><strong>{linkedCustomer?.owner ?? currentCase.owner}</strong></div></Panel>
      <Panel title="Related commitments" hint={`${linkedCommitments.length} entries from the shared ledger`}>{linkedCommitments.length ? linkedCommitments.map((item) => <div className="connected-record" key={item.promise}><span className="record-type">DUE {formatCommitmentDue(item).toUpperCase()}</span><strong>{item.promise}</strong><small>{item.owner}</small><Status tone={getCommitmentTone(item)}>{getCommitmentDisplayStatus(item)}</Status></div>) : <p className="workspace-note">No linked commitments are recorded.</p>}</Panel>
      <Panel title="Case activity" hint="Timeline generated from linked shared records"><Timeline entries={relatedCases.slice(0, 4).map((record) => ({ time: record.date, title: record.title, detail: `${record.id} · ${record.status} · ${record.owner}`, tone: record.tone }))} /></Panel>
    </aside>
    {createCaseModal}
  </div>
}
