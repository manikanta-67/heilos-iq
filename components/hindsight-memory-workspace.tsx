'use client'

import { useMemo, useState } from 'react'
import { Activity, AlertCircle, CheckCircle2, Clock3, Database, KeyRound, RefreshCw, Search, ShieldCheck, Sparkles, UploadCloud, XCircle } from 'lucide-react'

type MemoryType = 'world' | 'experience' | 'observation' | string

type RecallMemory = { type: MemoryType; text: string }
type ApiSuccess = {
  ok: true
  action: 'status' | 'retain' | 'recall'
  status: string
  bankName?: string
  checkedAt?: string
  occurredAt?: string
  message?: string
  memories?: RecallMemory[]
  resultCount?: number
  source?: string
}
type ApiFailure = { ok: false; code?: string; error: string }
type OperationEntry = { id: string; action: 'status' | 'retain' | 'recall'; outcome: 'success' as const | 'failed'; at: string; detail: string }

function isApiSuccess(value: unknown): value is ApiSuccess {
  if (!value || typeof value !== 'object' || !('ok' in value) || value.ok !== true) return false
  if (!('action' in value) || !['status', 'retain', 'recall'].includes(String(value.action))) return false
  return 'status' in value && typeof value.status === 'string'
}

function isApiFailure(value: unknown): value is ApiFailure {
  return Boolean(value && typeof value === 'object' && 'ok' in value && value.ok === false && 'error' in value && typeof value.error === 'string')
}

function readableTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function HindsightMemoryWorkspace() {
  const [accessToken, setAccessToken] = useState('')
  const [busy, setBusy] = useState<'status' | 'retain' | 'recall' | null>(null)
  const [connection, setConnection] = useState<'not-checked' | 'connected' | 'unavailable'>('not-checked')
  const [bankName, setBankName] = useState('')
  const [notice, setNotice] = useState('Enter the demo access token configured by the project operator, then test the connection.')
  const [memories, setMemories] = useState<RecallMemory[]>([])
  const [operations, setOperations] = useState<OperationEntry[]>([])
  const [lastFailedAction, setLastFailedAction] = useState<'status' | 'retain' | 'recall' | null>(null)

  const canRun = accessToken.trim().length >= 16 && busy === null
  const latestOperation = operations[0] ?? null
  const experienceCount = useMemo(() => memories.filter((item) => item.type === 'experience').length, [memories])

  async function run(action: 'status' | 'retain' | 'recall') {
    if (!canRun && busy === null) {
      setNotice('Enter the demo access token before requesting a Hindsight operation.')
      return
    }
    if (busy !== null) return
    setBusy(action)
    setNotice(action === 'retain' ? 'Sending the fixed synthetic interaction to Hindsight…' : action === 'recall' ? 'Retrieving the earlier interaction from Hindsight…' : 'Checking the configured Hindsight bank…')
    try {
      const response = await fetch('/api/hindsight-demo', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken.trim()}`,
        },
        body: JSON.stringify({ action }),
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        const message = response.status === 404
          ? 'The Hindsight backend endpoint is not included in this frontend-only package. Implement POST /api/hindsight-demo using docs/FRONTEND-API-CONTRACT.md.'
          : `The Hindsight service returned a non-JSON response (HTTP ${response.status}).`
        setLastFailedAction(action)
        setOperations((current) => [{ id: `${Date.now()}-${current.length}`, action, outcome: 'failed' as const, at: new Date().toISOString(), detail: message }, ...current].slice(0, 8))
        setNotice(message)
        if (action === 'status') setConnection('unavailable')
        return
      }
      const payload: unknown = await response.json()
      if (!response.ok || !isApiSuccess(payload)) {
        const failure = isApiFailure(payload) ? payload : { ok: false as const, error: `Hindsight request failed with HTTP ${response.status}.` }
        if (action === 'status' && ['NOT_CONFIGURED', 'HINDSIGHT_OPERATION_FAILED'].includes(failure.code ?? '')) setConnection('unavailable')
        setLastFailedAction(action)
        setOperations((current) => [{ id: `${Date.now()}-${current.length}`, action, outcome: 'failed' as const, at: new Date().toISOString(), detail: failure.error }, ...current].slice(0, 8))
        setNotice(failure.error)
        return
      }

      if (action === 'status') {
        setConnection('connected')
        setBankName(payload.bankName ?? 'Configured Hindsight bank')
        setNotice(`Hindsight connection verified at ${readableTime(payload.checkedAt ?? new Date().toISOString())}.`)
      } else if (action === 'retain') {
        setNotice(payload.message ?? 'Hindsight retain call completed.')
        setLastFailedAction(null)
      } else {
        const returned = Array.isArray(payload.memories) ? payload.memories : []
        setMemories(returned.filter((item) => typeof item.text === 'string' && typeof item.type === 'string'))
        setNotice(returned.length ? `Hindsight returned ${returned.length} relevant memory result${returned.length === 1 ? '' : 's'}.` : 'Hindsight returned no relevant memories for this query. No results have been invented.')
        setLastFailedAction(null)
      }

      setOperations((current) => [{
        id: `${Date.now()}-${current.length}`,
        action,
        outcome: 'success' as const,
        at: payload.occurredAt ?? payload.checkedAt ?? new Date().toISOString(),
        detail: action === 'status' ? `Connection checked · ${payload.bankName ?? 'bank profile returned'}` : action === 'retain' ? 'Retain call completed for synthetic fixture' : `Recall call completed · ${payload.resultCount ?? 0} results`,
      }, ...current].slice(0, 8))
      if (action === 'status') setLastFailedAction(null)
    } catch {
      setLastFailedAction(action)
      setOperations((current) => [{ id: `${Date.now()}-${current.length}`, action, outcome: 'failed' as const, at: new Date().toISOString(), detail: 'The application endpoint could not be reached.' }, ...current].slice(0, 8))
      setNotice('The application endpoint could not be reached. Check the app server and retry.')
      if (action === 'status') setConnection('unavailable')
    } finally {
      setBusy(null)
    }
  }

  return <div className="workspace-stack">
    <div className="hindsight-status-grid">
      <article className="workspace-card hindsight-connection-card">
        <div className="hindsight-card-heading"><span className="metric-glyph sage"><Database size={16} /></span><div><span className="eyebrow-small">LONG-TERM MEMORY PROVIDER</span><h2>Hindsight connection</h2></div></div>
        <div className="hindsight-state-line">
          <span className={`hindsight-state-dot ${connection}`} />
          <strong>{connection === 'connected' ? 'Connected and verified' : connection === 'unavailable' ? 'Unavailable / not verified' : 'Not checked yet'}</strong>
        </div>
        <p>{connection === 'connected' ? `The configured bank “${bankName}” responded to a real profile request.` : 'Provider health is not assumed. Run a connection check to verify the configured Hindsight bank.'}</p>
        <button className="workspace-secondary" type="button" onClick={() => void run('status')} disabled={!canRun || busy !== null}><RefreshCw size={14} />{busy === 'status' ? 'Checking…' : 'Test connection'}</button>
      </article>
      <article className="workspace-card hindsight-metric-card"><span className="eyebrow-small">THIS BROWSER SESSION</span><strong>{operations.filter((item) => item.outcome === 'success').length}</strong><span>Successful provider calls</span><small>Session-only activity, not a durable operations ledger.</small></article>
      <article className="workspace-card hindsight-metric-card"><span className="eyebrow-small">RETRIEVAL RESULTS</span><strong>{memories.length}</strong><span>Actual Hindsight memories</span><small>{experienceCount} classified as experience by Hindsight.</small></article>
    </div>

    <section className="workspace-card hindsight-access-card">
      <div className="workspace-section-title"><div><h2>Demo operator access</h2><p>The access token is held only in component memory and is not stored in browser storage.</p></div><StatusLabel /></div>
      <label className="hindsight-token-field"><span><KeyRound size={14} /> Hindsight demo access token</span><input type="password" autoComplete="off" spellCheck={false} value={accessToken} onChange={(event) => setAccessToken(event.target.value)} placeholder="Paste HINDSIGHT_DEMO_ACCESS_TOKEN" aria-label="Hindsight demo access token" /></label>
      <div className="hindsight-notice" role="status"><ShieldCheck size={15} /><span>{notice}</span></div>
    </section>

    <section className="workspace-card">
      <div className="workspace-section-title"><div><h2>Controlled retain → later recall</h2><p>A fixed fictional interaction; no customer-entered or production data is accepted by this demo endpoint.</p></div><span className="demo-period-label">Synthetic fixture · RI-2048</span></div>
      <div className="hindsight-scenario-grid">
        <article className="hindsight-scenario-step"><span className="eyebrow-small">01 · FIRST INTERACTION</span><h3>Marlow &amp; Finch</h3><p>Replacement shipment 8831 needs a delivery-window update. The sample Promise Ledger shows an open follow-up assigned to N. Patel, due 18 December 2026 at 10:00 IST.</p><span className="workspace-status brass"><i />Retain candidate</span></article>
        <article className="hindsight-scenario-step"><span className="eyebrow-small">02 · NEW CONTACT</span><h3>Customer returns</h3><p>“Can you update me on replacement shipment 8831?”</p><span className="workspace-status neutral"><i />Separate later interaction</span></article>
      </div>
      <div className="hindsight-action-row">
        <button className="workspace-primary" type="button" onClick={() => void run('retain')} disabled={!canRun || busy !== null}><UploadCloud size={14} />{busy === 'retain' ? 'Retaining…' : 'Retain synthetic interaction'}</button>
        <button className="workspace-secondary" type="button" onClick={() => void run('recall')} disabled={!canRun || busy !== null}><Search size={14} />{busy === 'recall' ? 'Recalling…' : 'Recall later context'}</button>
        <button className="workspace-secondary" type="button" onClick={() => lastFailedAction && void run(lastFailedAction)} disabled={!canRun || busy !== null || !lastFailedAction}><RefreshCw size={14} />Retry failed operation</button>
      </div>
    </section>

    <div className="workspace-columns">
      <section className="workspace-card">
        <div className="workspace-section-title"><div><h2>Returned memory evidence</h2><p>Verbatim text from the last successful Hindsight recall response, capped for display.</p></div><span className="demo-period-label">{memories.length} results</span></div>
        {memories.length ? <div className="hindsight-memory-list">{memories.map((memory, index) => <article className="hindsight-memory-item" key={`${memory.type}-${index}-${memory.text.slice(0, 24)}`}><div><span className="eyebrow-small">HINDSIGHT TYPE · {memory.type}</span><span className="workspace-status sage"><i />Returned by provider</span></div><p>{memory.text}</p></article>)}</div> : <div className="workspace-empty-state"><Search size={20} /><strong>No recall results loaded</strong><span>Run a successful recall operation to inspect actual provider output. An empty response stays empty.</span></div>}
      </section>
      <section className="workspace-card">
        <div className="workspace-section-title"><div><h2>Recent provider calls</h2><p>In-memory browser session log; refresh clears this list.</p></div><Activity size={16} /></div>
        {operations.length ? <div className="hindsight-operation-list">{operations.map((operation) => <article className="hindsight-operation-row" key={operation.id}><span className={`hindsight-operation-icon ${operation.outcome}`}>{operation.outcome === 'success' ? <CheckCircle2 size={15} /> : <XCircle size={15} />}</span><div><strong>{operation.action.toUpperCase()} · {operation.outcome}</strong><small>{operation.detail}</small><time>{readableTime(operation.at)}</time></div></article>)}</div> : <div className="workspace-empty-state"><Clock3 size={20} /><strong>No provider calls in this session</strong><span>Calls appear here only after an actual server request completes.</span></div>}
      </section>
    </div>

    <section className="hindsight-safety-note"><AlertCircle size={16} /><div><strong>Demo boundary</strong><p>This route is restricted to one fixed synthetic customer scenario and a separate operator token. It is not a production tenant-authentication system, not an organisation-scoped customer-memory service, and not a durable operations ledger. Do not use it with real customer data. Connect it to authenticated Supabase organisation membership and server-side RLS before production use.</p></div></section>
  </div>
}

function StatusLabel() {
  return <span className="workspace-status brass"><i />Operator-only demo</span>
}
