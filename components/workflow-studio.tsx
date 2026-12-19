'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  ArrowDownToLine, Beaker, Check, ChevronDown, CircleAlert,
  GitBranch, Pause, Play, Plus, RefreshCw, ShieldCheck, Sparkles,
  Trash2, Upload, Workflow,
} from 'lucide-react'
import { useDemoData } from '@/components/demo-data-provider'
import { downloadJson } from '@/lib/csv'
import { createLocalId } from '@/lib/identifiers'
import {
  defaultWorkflowRules, parseWorkflowRules, serializeWorkflowRules,
  simulateWorkflowRules, validateNewWorkflowRule,
  type WorkflowAction, type WorkflowPriority, type WorkflowRule, type WorkflowTrigger,
} from '@/lib/workflow-studio'

const STORAGE_KEY = 'heilos-iq-workflow-rules-v1'
const triggerLabels: Record<WorkflowTrigger, string> = {
  'commitment-overdue': 'Commitment becomes overdue',
  'commitment-due-within': 'Commitment due within a window',
  'case-contradiction': 'Case has conflicting information',
  'case-evidence-gap': 'Case needs evidence review',
  'customer-at-risk': 'Customer health requires attention',
}
const actionLabels: Record<WorkflowAction, string> = {
  'prepare-owner-update': 'Prepare an owner update',
  'request-evidence-review': 'Request an evidence review',
  'prepare-escalation': 'Prepare an escalation brief',
  'prepare-customer-check-in': 'Prepare a customer check-in',
}
const priorityLabels: Record<WorkflowPriority, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' }

export function WorkflowStudioWorkspace() {
  const { customers, records, commitments } = useDemoData()
  const [rules, setRules] = useState<WorkflowRule[]>(defaultWorkflowRules)
  const [hydrated, setHydrated] = useState(false)
  const [filter, setFilter] = useState<'All' | 'Enabled' | 'Paused'>('All')
  const [showCreate, setShowCreate] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [simulationAt, setSimulationAt] = useState(() => Date.now())
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const policyInputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [trigger, setTrigger] = useState<WorkflowTrigger>('commitment-overdue')
  const [action, setAction] = useState<WorkflowAction>('prepare-owner-update')
  const [priority, setPriority] = useState<WorkflowPriority>('high')
  const [windowHours, setWindowHours] = useState(24)

  useEffect(() => {
    try {
      const saved = parseWorkflowRules(window.localStorage.getItem(STORAGE_KEY))
      if (saved) setRules(saved)
    } catch {
      setNotice('Saved local rules could not be read. The built-in demonstration rules remain available.')
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeWorkflowRules(rules))
    } catch {
      setNotice('Browser storage is unavailable. Changes will remain only for this page session.')
    }
  }, [rules, hydrated])

  useEffect(() => {
    function syncPolicyTab(event: StorageEvent) {
      if (event.key !== STORAGE_KEY || event.newValue === null) return
      const incoming = parseWorkflowRules(event.newValue)
      if (incoming) setRules(incoming)
    }
    window.addEventListener('storage', syncPolicyTab)
    return () => window.removeEventListener('storage', syncPolicyTab)
  }, [])

  const simulation = useMemo(() => simulateWorkflowRules(rules, {
    customers, records, commitments, now: simulationAt,
  }), [rules, customers, records, commitments, simulationAt])

  const filteredRules = rules.filter((rule) => filter === 'All' || (filter === 'Enabled' ? rule.enabled : !rule.enabled))
  const activeRules = rules.filter((rule) => rule.enabled).length
  const pausedRules = rules.length - activeRules
  const criticalMatches = simulation.byPriority.critical + simulation.byPriority.high

  function toggleRule(ruleId: string) {
    setRules((current) => current.map((rule) => rule.id === ruleId
      ? { ...rule, enabled: !rule.enabled, updatedAt: new Date().toISOString() }
      : rule))
    setNotice('Rule state updated locally. No external automation has been executed.')
  }

  function deleteRule(ruleId: string) {
    setRules((current) => current.filter((rule) => rule.id !== ruleId))
    setExpanded((current) => current === ruleId ? null : current)
    setNotice('Rule removed from this browser’s demonstration policy set.')
  }

  function createRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validation = validateNewWorkflowRule({ name, description, trigger, action, priority, windowHours })
    if (validation) {
      setFormError(validation)
      return
    }
    if (rules.length >= 50) {
      setFormError('This demonstration supports up to 50 policies.')
      return
    }
    const now = new Date().toISOString()
    const next: WorkflowRule = {
      id: createLocalId('rule'),
      name: name.trim(),
      description: description.trim() || 'Created in the local HEILOS IQ policy preview.',
      trigger, action, priority, enabled: true, windowHours,
      createdAt: now, updatedAt: now,
    }
    setRules((current) => [next, ...current])
    setShowCreate(false)
    setName('')
    setDescription('')
    setFormError('')
    setExpanded(next.id)
    setNotice('Policy created locally. Run a simulation to preview matching records.')
  }

  function resetRules() {
    setRules(defaultWorkflowRules)
    setNotice('Built-in demonstration policies restored.')
  }

  function runSimulation() {
    setSimulationAt(Date.now())
    setNotice('Simulation refreshed against the latest shared demonstration records. No actions were sent or executed.')
  }

  async function importPolicies(file: File | undefined) {
    if (!file) return
    if (file.size > 100_000 || !/\.json$/i.test(file.name)) {
      setNotice('Choose a JSON policy file smaller than 100 KB.')
      return
    }
    try {
      const parsed = parseWorkflowRules(await file.text())
      if (!parsed) {
        setNotice('Policy import rejected. The file contains invalid, duplicate, oversized or unsupported rule definitions.')
        return
      }
      setRules(parsed)
      setNotice(`Imported ${parsed.length} validated policies into this browser. No remote workflow was created.`)
    } catch {
      setNotice('Policy import failed. The selected file could not be read.')
    }
  }

  return <div className="workflow-studio">
    <section className="workflow-intro-panel">
      <div className="workflow-intro-copy">
        <span className="eyebrow-small"><Workflow size={12} /> POLICY DESIGN · DRY-RUN ENVIRONMENT</span>
        <h2>Turn continuity signals into consistent team playbooks.</h2>
        <p>Build transparent rules around commitments, contradictory information, evidence quality and customer health. Every simulation explains its match and previews a recommended response before any human takes action.</p>
        <div className="workflow-intro-actions">
          <button type="button" className="workspace-primary" onClick={runSimulation}><Play size={14} /> Run simulation</button>
          <button type="button" className="workspace-secondary" onClick={() => setShowCreate(true)}><Plus size={14} /> Create policy</button>
          <button type="button" className="workspace-secondary" onClick={() => policyInputRef.current?.click()}><Upload size={14} /> Import policies</button>
          <input ref={policyInputRef} className="sr-only" type="file" accept=".json,application/json" aria-label="Import HEILOS IQ workflow policies" onChange={(event: ChangeEvent<HTMLInputElement>) => { const file = event.currentTarget.files?.[0]; void importPolicies(file); event.currentTarget.value = '' }} />
          <button type="button" className="workspace-secondary" onClick={() => downloadJson(`heilos-iq-workflow-policies-${new Date().toISOString().slice(0, 10)}.json`, { product: 'HEILOS IQ', mode: 'local-policy-preview', exportedAt: new Date().toISOString(), rules: JSON.parse(serializeWorkflowRules(rules)) })}><ArrowDownToLine size={14} /> Export policies</button>
          <button type="button" className="workspace-secondary" onClick={() => downloadJson(`heilos-iq-workflow-simulation-${new Date().toISOString().slice(0, 10)}.json`, { product: 'HEILOS IQ', mode: 'preview-only', ...simulation })}><ArrowDownToLine size={14} /> Export results</button>
        </div>
      </div>
      <div className="workflow-intro-mark"><div><GitBranch size={27} /><span>RULES → SIGNALS → REVIEW</span></div><small>Human approval remains in control</small></div>
    </section>

    <section className="workflow-metrics" aria-label="Workflow policy metrics">
      <article className="workflow-metric"><span>Policies</span><strong>{rules.length}</strong><small>{activeRules} enabled · {pausedRules} paused</small></article>
      <article className="workflow-metric"><span>Simulation matches</span><strong>{simulation.matches.length}</strong><small>Across {simulation.evaluatedRecords} shared records</small></article>
      <article className="workflow-metric"><span>Higher priority</span><strong>{criticalMatches}</strong><small>Critical and high recommendations</small></article>
      <article className="workflow-metric"><span>Last simulated</span><strong>{new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(simulation.simulatedAt))}</strong><small>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(simulation.simulatedAt))}</small></article>
    </section>

    {notice && <div className="workflow-notice" role="status"><Check size={14} />{notice}<button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}>Dismiss</button></div>}

    <div className="workflow-main-grid">
      <section className="workspace-card workflow-rules-card">
        <div className="workspace-section-title"><div><h2>Policy library</h2><p>Versioned local rules · maximum 50 policies</p></div><span className="workflow-state-label"><ShieldCheck size={13} /> Human-in-the-loop</span></div>
        <div className="workflow-rule-filters" role="group" aria-label="Filter policies">
          {(['All', 'Enabled', 'Paused'] as const).map((item) => <button key={item} type="button" className={filter === item ? 'selected' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}{item === 'All' ? rules.length : item === 'Enabled' ? activeRules : pausedRules}</button>)}
          <button type="button" className="workflow-reset-link" onClick={resetRules}>Restore defaults</button>
        </div>
        <div className="workflow-rule-list">
          {filteredRules.map((rule) => <article className={`workflow-rule ${expanded === rule.id ? 'expanded' : ''}`} key={rule.id}>
            <button className="workflow-rule-summary" type="button" aria-expanded={expanded === rule.id} onClick={() => setExpanded((current) => current === rule.id ? null : rule.id)}>
              <span className={`workflow-rule-icon ${rule.priority}`}><GitBranch size={15} /></span>
              <span className="workflow-rule-main"><strong>{rule.name}</strong><small>{triggerLabels[rule.trigger]} · {actionLabels[rule.action]}</small></span>
              <span className={`workflow-priority ${rule.priority}`}>{priorityLabels[rule.priority]}</span>
              <ChevronDown size={15} className="workflow-chevron" />
            </button>
            {expanded === rule.id && <div className="workflow-rule-detail">
              <p>{rule.description}</p>
              <div className="workflow-rule-detail-grid"><div><span>Trigger</span><strong>{triggerLabels[rule.trigger]}</strong></div><div><span>Recommended action</span><strong>{actionLabels[rule.action]}</strong></div><div><span>Due window</span><strong>{rule.windowHours} hours</strong></div><div><span>Updated</span><strong>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(rule.updatedAt))}</strong></div></div>
              <div className="workflow-rule-controls"><button type="button" className="workspace-secondary" onClick={() => toggleRule(rule.id)}>{rule.enabled ? <><Pause size={13} /> Pause policy</> : <><Play size={13} /> Enable policy</>}</button><button type="button" className="workflow-danger-link" onClick={() => deleteRule(rule.id)}><Trash2 size={13} /> Delete policy</button></div>
            </div>}
          </article>)}
          {filteredRules.length === 0 && <div className="workflow-empty"><Workflow size={24} /><strong>No policies in this view</strong><span>Change the filter or create a new policy.</span></div>}
        </div>
      </section>

      <section className="workspace-card workflow-simulation-card">
        <div className="workspace-section-title"><div><h2>Simulation results</h2><p>Explainable matches from the current sample snapshot</p></div><button type="button" className="workspace-icon-button" title="Refresh simulation" aria-label="Refresh simulation" onClick={runSimulation}><RefreshCw size={14} /></button></div>
        <div className="workflow-simulation-summary"><div><span>Critical</span><strong>{simulation.byPriority.critical}</strong></div><div><span>High</span><strong>{simulation.byPriority.high}</strong></div><div><span>Medium</span><strong>{simulation.byPriority.medium}</strong></div><div><span>Low</span><strong>{simulation.byPriority.low}</strong></div></div>
        <div className="workflow-match-list">
          {simulation.matches.slice(0, 12).map((match) => <article key={match.id} className="workflow-match">
            <div className="workflow-match-head"><span className={`workflow-priority ${match.priority}`}>{priorityLabels[match.priority]}</span><small>{match.entityType.toUpperCase()} · {match.entityId}</small></div>
            <strong>{match.entityLabel}</strong><span className="workflow-match-customer">{match.customer} · {match.owner}</span>
            <p>{match.explanation}</p>
            <div className="workflow-match-action"><Sparkles size={13} /><span>{match.recommendedAction}</span></div>
          </article>)}
          {simulation.matches.length === 0 && <div className="workflow-empty"><Beaker size={24} /><strong>No policies matched</strong><span>Enable a policy or update the shared sample records to preview a match.</span></div>}
          {simulation.matches.length > 12 && <p className="workflow-truncation">Showing 12 of {simulation.matches.length} matches. Export policies to review rule definitions; the result cap is 1,000.</p>}
        </div>
        <div className="workflow-simulation-foot"><CircleAlert size={13} /><span>Preview only. No message, email, case update, escalation or external integration was executed.</span></div>
      </section>
    </div>

    <section className="workspace-card workflow-method-card">
      <div className="workspace-section-title"><div><h2>How policy evaluation works</h2><p>Deterministic rules, visible reasoning and human approval</p></div></div>
      <div className="workflow-method-steps">
        <div><b>01</b><strong>Observe</strong><p>Read the current customer, case and commitment snapshot.</p></div>
        <div><b>02</b><strong>Evaluate</strong><p>Apply typed trigger rules using an injectable clock and bounded inputs.</p></div>
        <div><b>03</b><strong>Explain</strong><p>Show which condition matched and identify the affected record.</p></div>
        <div><b>04</b><strong>Review</strong><p>A human decides whether to take action through the relevant module.</p></div>
      </div>
      <p className="workspace-note">Policies are stored only in this browser. They are not a production scheduler, permissions boundary or server-side automation engine. To deploy real automations, move rule execution and authorization to a trusted backend.</p>
    </section>

    {showCreate && <div className="workspace-modal-scrim" role="presentation"><form className="workspace-modal workflow-create-modal" onSubmit={createRule} aria-labelledby="workflow-create-title">
      <div className="workspace-modal-head"><div><span className="eyebrow-small">POLICY DESIGNER · LOCAL DEMO</span><h3 id="workflow-create-title">Create workflow policy</h3></div><button type="button" className="workspace-icon-button" aria-label="Close policy form" onClick={() => { setShowCreate(false); setFormError('') }}>×</button></div>
      <p className="workspace-modal-description">Define a trigger and a recommended action. New policies start enabled but remain simulation-only.</p>
      <label>Policy name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} placeholder="e.g. Escalate unverified closure" /></label>
      <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={500} placeholder="Explain the intent and expected human review." /></label>
      <label>When this happens<select value={trigger} onChange={(event) => setTrigger(event.target.value as WorkflowTrigger)}>{Object.entries(triggerLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {trigger === 'commitment-due-within' && <label>Due window (hours)<input type="number" min={1} max={168} step={1} value={windowHours} onChange={(event) => setWindowHours(Number(event.target.value))} /></label>}
      <label>Prepare this response<select value={action} onChange={(event) => setAction(event.target.value as WorkflowAction)}>{Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value as WorkflowPriority)}>{Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {formError && <p className="workspace-form-error" role="alert">{formError}</p>}
      <div className="workspace-modal-actions"><button type="button" className="workspace-secondary" onClick={() => { setShowCreate(false); setFormError('') }}>Cancel</button><button type="submit" className="workspace-primary"><Plus size={13} /> Create policy</button></div>
    </form></div>}
  </div>
}
