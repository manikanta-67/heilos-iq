'use client'

import { useEffect, useState, type FormEvent } from 'react'

import { downloadCsv } from '@/lib/csv'

import { formatCommitmentDue, fromDateTimeLocalValue, isFutureDeadline, toDateTimeLocalValue } from '@/lib/commitment-logic'

import { createLocalId } from '@/lib/identifiers'

import type { WorkspaceCommand } from '@/components/command-palette'

import { WorkflowStudioWorkspace } from '@/components/workflow-studio'
import { HindsightMemoryWorkspace } from '@/components/hindsight-memory-workspace'

import { useDemoData } from '@/components/demo-data-provider'
import { Download, Plus, X } from 'lucide-react'

import { type ModuleName, descriptions } from './workspaces/shared'
import { CustomersWorkspace, InboxWorkspace } from './workspaces/customers-inbox'
import { GraphWorkspace, PromiseWorkspace, ResolutionWorkspace, ContradictionWorkspace } from './workspaces/operations'
import { CopilotWorkspace, MemoryLabWorkspace, VoiceWorkspace, AnalyticsWorkspace, AuditWorkspace } from './workspaces/intelligence'
import { SettingsWorkspace, GenericWorkspace } from './workspaces/settings'

export function RecallWorkspaces({ activeNav, onNavigate, command = null, onCommandHandled }: { activeNav: string; onNavigate: (module: string) => void; command?: WorkspaceCommand | null | undefined; onCommandHandled?: (() => void) | undefined }) {
  const name = activeNav as ModuleName
  const description = descriptions[name]
  const { customers: customerData, records: recordData, commitments: commitmentData, addCustomer, addRecord, addCommitment } = useDemoData()
  const [createOpen, setCreateOpen] = useState(false)
  const [createTitle, setCreateTitle] = useState('')
  const [createOwner, setCreateOwner] = useState('')
  const [createCustomer, setCreateCustomer] = useState('Marlow & Finch')
  const [createDue, setCreateDue] = useState('')
  const [createTier, setCreateTier] = useState('Growth')
  const [createEmail, setCreateEmail] = useState('')
  const [createPhone, setCreatePhone] = useState('')
  const [formError, setFormError] = useState('')
  if (!description) return null

  const createsRecord = name === 'Support inbox'
  const createsCustomer = name === 'Customers'
  const createsCommitment = name === 'Promise ledger'
  const isWorkflowStudio = name === 'Workflow studio'
  const primaryLabel = createsCustomer ? 'Add customer' : createsRecord ? 'New case' : createsCommitment ? 'Add commitment' : 'Export records'

  function openCreate() {
    setCreateTitle('')
    setCreateOwner('')
    setCreateDue('')
    setCreateEmail('')
    setCreatePhone('')
    setFormError('')
    if (customerData[0]) setCreateCustomer(customerData[0].name)
    setCreateOpen(true)
  }

  useEffect(() => {
    if (!command) return
    const createTarget = command.kind === 'create-case' ? 'Support inbox'
      : command.kind === 'create-customer' ? 'Customers'
      : command.kind === 'create-commitment' ? 'Promise ledger'
      : null
    if (createTarget && activeNav === createTarget) {
      openCreate()
      onCommandHandled?.()
    }
  }, [command, activeNav, onCommandHandled])

  function handlePrimaryAction() {
    if (createsCustomer || createsRecord || createsCommitment) {
      openCreate()
      return
    }
    downloadCsv(`${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-demo-export.csv`,
      ['ID', 'Record', 'Customer', 'Owner', 'Status', 'Updated'],
      recordData.map((record) => [record.id, record.title, record.customer, record.owner, record.status, record.date]))
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = createTitle.trim()
    const owner = createOwner.trim()
    if (!title || !owner) {
      setFormError('Complete the required fields before saving.')
      return
    }
    if (createsCustomer) {
      if (customerData.some((customer) => customer.name.toLowerCase() === title.toLowerCase())) {
        setFormError('A customer with this name already exists in the demo workspace.')
        return
      }
      const created = addCustomer({
        name: title,
        initials: title.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
        tier: createTier,
        cases: '0 open · 0 resolved',
        health: 'Stable',
        tone: 'sage',
        last: 'Just added',
        owner,
        email: createEmail.trim(),
        phone: createPhone.trim(),
      })
      if (!created) {
        setFormError('The customer could not be saved. Check for a duplicate name and try again.')
        return
      }
    } else if (createsRecord) {
      const created = addRecord({
        id: createLocalId('RI'),
        title,
        customer: createCustomer,
        detail: 'Created in the local frontend demonstration',
        owner,
        status: 'Open',
        tone: 'brass',
        date: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date()),
        proofLevel: 0,
        sources: [],
      })
      if (!created) {
        setFormError('The case could not be saved because the selected customer no longer exists. Refresh and try again.')
        return
      }
    } else if (createsCommitment) {
      if (!createDue) {
        setFormError('Choose a due date for this commitment.')
        return
      }
      if (commitmentData.some((item) => item.promise.toLowerCase() === title.toLowerCase() && item.customer === createCustomer)) {
        setFormError('A commitment with this description already exists in the demo workspace.')
        return
      }
      const dueAt = fromDateTimeLocalValue(createDue)
      if (!dueAt || !isFutureDeadline(dueAt)) {
        setFormError('Choose a valid future date and time. The deadline must be later than now.')
        return
      }
      const created = addCommitment({
        promise: title,
        customer: createCustomer,
        owner,
        due: formatCommitmentDue({ due: dueAt, dueAt }),
        dueAt,
        status: 'Awaiting approval',
        approvalStatus: 'pending',
        tone: 'neutral',
      })
      if (!created) {
        setFormError('The commitment could not be saved. Verify its customer reference and try again.')
        return
      }
    }
    setCreateOpen(false)
  }

  return <>
    <section className="module-workspace" aria-labelledby="module-title">
      <header className="module-header">
        <div><div className="eyebrow"><span className="eyebrow-line" /> HEILOS IQ · WORKSPACE</div><h1 id="module-title">{name}</h1><p>{description}</p></div>
        <div className="module-header-actions">
          <span className="demo-period-label">Sample snapshot · 18 Dec 2026</span>
          {!isWorkflowStudio && <button className="workspace-primary" type="button" onClick={handlePrimaryAction}>{createsCustomer || createsRecord || createsCommitment ? <Plus size={14} /> : <Download size={14} />}{primaryLabel}</button>}
        </div>
      </header>
      {name === 'Workflow studio' ? <WorkflowStudioWorkspace /> : name === 'Customers' ? <CustomersWorkspace command={command} onCommandHandled={onCommandHandled} /> : name === 'Support inbox' ? <InboxWorkspace command={command} onCommandHandled={onCommandHandled} onNavigate={onNavigate} /> : name === 'Continuity graph' ? <GraphWorkspace onNavigate={onNavigate} /> : name === 'Promise ledger' ? <PromiseWorkspace onCreate={openCreate} command={command} onCommandHandled={onCommandHandled} /> : name === 'Resolution intelligence' ? <ResolutionWorkspace /> : name === 'Contradiction watch' ? <ContradictionWorkspace /> : name === 'AI copilot' ? <CopilotWorkspace /> : name === 'Memory explorer' ? <HindsightMemoryWorkspace /> : name === 'Memory impact lab' ? <MemoryLabWorkspace onNavigate={onNavigate} /> : name === 'Voice intelligence' ? <VoiceWorkspace /> : name === 'Analytics' ? <AnalyticsWorkspace /> : name === 'Security & audit' ? <AuditWorkspace /> : name === 'Settings' ? <SettingsWorkspace /> : <GenericWorkspace name={name} />}
    </section>
    {createOpen && <div className="workspace-modal-scrim" role="presentation"><form className="workspace-modal" onSubmit={submitCreate} aria-labelledby="create-record-title">
      <div className="workspace-modal-head"><div><span className="eyebrow-small">HEILOS IQ · LOCAL DEMO</span><h3 id="create-record-title">{primaryLabel}</h3></div><button type="button" className="workspace-icon-button" aria-label="Close form" onClick={() => setCreateOpen(false)}><X size={15} /></button></div>
      <p className="workspace-modal-description">This creates a fictional record in this browser and updates the connected demo views.</p>
      <label>{createsCustomer ? 'Customer name' : createsRecord ? 'Case subject' : 'Commitment description'}<input autoFocus value={createTitle} onChange={(event) => setCreateTitle(event.target.value)} required maxLength={100} placeholder={createsCustomer ? 'e.g. Cedar & Stone' : createsRecord ? 'e.g. Confirm replacement tracking' : 'e.g. Send revised delivery window'} /></label>
      {!createsCustomer && <label>Customer<select value={createCustomer} onChange={(event) => setCreateCustomer(event.target.value)} required>{customerData.map((customer) => <option key={customer.name} value={customer.name}>{customer.name}</option>)}</select></label>}
      <label>{createsCustomer ? 'Relationship owner' : 'Responsible employee'}<input value={createOwner} onChange={(event) => setCreateOwner(event.target.value)} required maxLength={80} placeholder="e.g. Alex Rivera" /></label>
      {createsCustomer && <><label>Customer segment<select value={createTier} onChange={(event) => setCreateTier(event.target.value)}><option>Growth</option><option>Strategic</option><option>Enterprise</option></select></label><label>Contact email<input type="email" value={createEmail} onChange={(event) => setCreateEmail(event.target.value)} maxLength={160} placeholder="support@example.com" /></label><label>Contact phone<input type="tel" value={createPhone} onChange={(event) => setCreatePhone(event.target.value)} maxLength={40} placeholder="+1 202 555 0100" /></label></>}
      {createsCommitment && <><label>Due date and time<input type="datetime-local" min={toDateTimeLocalValue(new Date().toISOString())} value={createDue} onChange={(event) => setCreateDue(event.target.value)} required /></label><p className="workspace-note">This creates a candidate promise. It will remain inactive until a human reviewer approves it in the Promise Ledger.</p></>}
      {formError && <p className="workspace-form-error" role="alert">{formError}</p>}
      <div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => setCreateOpen(false)}>Cancel</button><button type="submit" className="workspace-primary">Save to demo workspace</button></div>
    </form></div>}
  </>
}
