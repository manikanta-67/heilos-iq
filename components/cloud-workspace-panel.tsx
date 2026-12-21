'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertCircle, ArrowDownToLine, Building2, CheckCircle2, Cloud,
  Database, KeyRound, LoaderCircle, LogIn, LogOut, MessageSquare,
  Plus, RefreshCw, RotateCw, ShieldCheck, UserRound, Users, Workflow,
} from 'lucide-react'

type SessionUser = { id: string; email?: string; displayName?: string }
type Organization = { id: string; name: string; slug: string; timezone: string; role: string }
type CloudCustomer = { id: string; organization_id: string; display_name: string; email: string | null; phone: string | null; created_at: string }
type MemoryOperation = { id: string; organization_id: string; operation_type: string; source_type: string; source_record_id: string; status: string; attempt_count: number; next_attempt_at: string | null; last_error_code: string | null; created_at: string; completed_at: string | null }
type ApiObject = Record<string, unknown>
type CloudReadiness = { schemaReady: boolean; rlsReady: boolean; schemaProbeAvailable: boolean; schemaVersion: string | null; tables: Record<string, boolean>; functions: Record<string, boolean>; rowLevelSecurity: Record<string, boolean>; integrations: { neonAdminDatabase: boolean; hindsightCredentials: boolean; memoryWorkerToken: boolean; geminiApiKey: boolean; geminiModelConfigured?: boolean }; workerScheduling: string }

async function readApiResponse(response: Response): Promise<ApiObject> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) throw new Error(response.status === 404 ? 'Backend API is not installed in this frontend-only package. Implement the routes in docs/FRONTEND-API-CONTRACT.md to enable cloud operations.' : `The backend returned a non-JSON response (HTTP ${response.status}).`)
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The server returned an invalid response.')
  return value as ApiObject
}

function apiMessage(value: ApiObject, fallback: string): string {
  const code = typeof value.code === 'string' ? value.code.replaceAll('_', ' ').toLowerCase() : ''
  const message = typeof value.message === 'string' ? value.message : ''
  return message || (code ? `${fallback}: ${code}.` : fallback)
}

async function sendApiRequest(path: string, init: RequestInit = {}) {
  return fetch(path, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
  })
}

async function apiRequest(path: string, init: RequestInit = {}) {
  let response = await sendApiRequest(path, init)
  // A request made with a near-expired cookie may race the session bootstrap.
  // Ask the server to refresh its HttpOnly cookie once, then replay the exact request
  // only when Neon Auth confirms the refreshed session. The browser never sees a token.
  if (response.status === 401 && !path.startsWith('/api/auth/')) {
    const sessionResponse = await sendApiRequest('/api/auth/session')
    if (sessionResponse.ok) {
      const session = await readApiResponse(sessionResponse)
      if (session.authenticated === true) response = await sendApiRequest(path, init)
    }
  }
  const value = await readApiResponse(response)
  if (!response.ok || value.ok !== true) throw new Error(apiMessage(value, `Request failed (${response.status})`))
  return value
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="cloud-field"><span>{label}</span>{children}</label>
}

function OperationStatus({ status }: { status: string }) {
  const normalized = status.toLowerCase()
  const tone = normalized === 'succeeded' ? 'good' : ['failed', 'dead_letter'].includes(normalized) ? 'bad' : 'pending'
  return <span className={`cloud-state ${tone}`}><i />{status.replaceAll('_', ' ')}</span>
}

export function CloudWorkspacePanel() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [cloudReadiness, setCloudReadiness] = useState<CloudReadiness | null>(null)
  const [organizationId, setOrganizationId] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [organizationAttempt, setOrganizationAttempt] = useState<{ name: string; idempotencyKey: string } | null>(null)
  const [customers, setCustomers] = useState<CloudCustomer[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [caseSubject, setCaseSubject] = useState('')
  const [casePriority, setCasePriority] = useState('normal')
  const [activeCase, setActiveCase] = useState<{ ticketId: string; conversationId: string; ticketRef: string; customerId: string; subject: string } | null>(null)
  const [interaction, setInteraction] = useState('')
  const [interactionAttempt, setInteractionAttempt] = useState<{ body: string; idempotencyKey: string } | null>(null)
  const [memoryOperations, setMemoryOperations] = useState<MemoryOperation[]>([])
  const [memories, setMemories] = useState<Array<{ id: string; text: string; type: string; sourceMessageId: string | null }>>([])
  const [recallState, setRecallState] = useState<'idle' | 'loading' | 'recalled' | 'empty' | 'unavailable'>('idle')
  const recallRequestRef = useRef(0)
  const sessionUserIdRef = useRef<string | null>(null)
  const sessionRequestRef = useRef(0)
  const activeOrganizationRef = useRef('')

  const selectedOrganization = useMemo(() => organizations.find((item) => item.id === organizationId) ?? null, [organizations, organizationId])
  const selectedCustomer = useMemo(() => customers.find((item) => item.id === selectedCustomerId) ?? null, [customers, selectedCustomerId])

  const loadOrganizations = useCallback(async (isCurrent: () => boolean = () => true) => {
    const result = await apiRequest('/api/organizations')
    const list = Array.isArray(result.organizations) ? result.organizations as Organization[] : []
    // An account/session refresh may finish after a newer one. Never commit stale memberships.
    if (!isCurrent()) return list
    setOrganizations(list)
    const currentId = activeOrganizationRef.current
    const nextId = list.some((item) => item.id === currentId) ? currentId : list[0]?.id ?? ''
    activeOrganizationRef.current = nextId
    setOrganizationId(nextId)
    return list
  }, [])

  const loadCustomers = useCallback(async (selectedOrg: string, isActive: () => boolean = () => activeOrganizationRef.current === selectedOrg) => {
    if (!selectedOrg) {
      if (isActive()) { setCustomers([]); setSelectedCustomerId('') }
      return []
    }
    const query = new URLSearchParams({ organizationId: selectedOrg })
    const result = await apiRequest(`/api/customers?${query.toString()}`)
    const list = Array.isArray(result.customers) ? result.customers as CloudCustomer[] : []
    // A slow response for the previous tenant must never overwrite the new tenant's list.
    if (!isActive()) return list
    setCustomers(list)
    setSelectedCustomerId((current) => list.some((item) => item.id === current) ? current : list[0]?.id ?? '')
    return list
  }, [])

  const loadOperations = useCallback(async (selectedOrg: string, isActive: () => boolean = () => activeOrganizationRef.current === selectedOrg) => {
    if (!selectedOrg) { if (isActive()) setMemoryOperations([]); return }
    const query = new URLSearchParams({ organizationId: selectedOrg })
    const result = await apiRequest(`/api/memory/operations?${query.toString()}`)
    // Never allow a stale tenant response to replace the current operation history.
    if (isActive()) setMemoryOperations(Array.isArray(result.operations) ? result.operations as MemoryOperation[] : [])
  }, [])

  const loadSession = useCallback(async () => {
    const requestId = ++sessionRequestRef.current
    const isCurrent = () => sessionRequestRef.current === requestId
    const result = await apiRequest('/api/auth/session')
    if (!isCurrent()) return
    if (result.authenticated === true && result.user && typeof result.user === 'object') {
      const nextUser = result.user as SessionUser
      if (sessionUserIdRef.current && sessionUserIdRef.current !== nextUser.id) {
        // A cookie can be replaced by a different account in another tab. Never
        // carry the previous account's tenant/customer context into that session.
        recallRequestRef.current += 1
        activeOrganizationRef.current = ''
        setOrganizations([]); setOrganizationId(''); setOrganizationAttempt(null); setOrganizationName('')
        setCustomers([]); setSelectedCustomerId(''); setCustomerName(''); setCustomerEmail(''); setCustomerPhone('')
        setMemoryOperations([]); setActiveCase(null); setCaseSubject(''); setInteraction('')
        setInteractionAttempt(null); setMemories([]); setRecallState('idle')
      }
      sessionUserIdRef.current = nextUser.id
      setSession(nextUser)
      const status = await apiRequest('/api/cloud/status')
      if (!isCurrent()) return
      const readiness: CloudReadiness = {
        schemaReady: status.schemaReady === true && status.rlsReady === true,
        rlsReady: status.rlsReady === true,
        schemaProbeAvailable: status.schemaProbeAvailable === true,
        schemaVersion: typeof status.schemaVersion === 'string' ? status.schemaVersion : null,
        tables: status.tables && typeof status.tables === 'object' ? status.tables as Record<string, boolean> : {},
        functions: status.functions && typeof status.functions === 'object' ? status.functions as Record<string, boolean> : {},
        rowLevelSecurity: status.rowLevelSecurity && typeof status.rowLevelSecurity === 'object' ? status.rowLevelSecurity as Record<string, boolean> : {},
        integrations: status.integrations && typeof status.integrations === 'object' ? status.integrations as CloudReadiness['integrations'] : { neonAdminDatabase: false, hindsightCredentials: false, memoryWorkerToken: false, geminiApiKey: false, geminiModelConfigured: false },
        workerScheduling: typeof status.workerScheduling === 'string' ? status.workerScheduling : 'not_verifiable_from_application_environment',
      }
      setCloudReadiness(readiness)
      if (readiness.schemaReady) await loadOrganizations(isCurrent)
      else {
        recallRequestRef.current += 1
        activeOrganizationRef.current = ''
        setOrganizations([]); setOrganizationId(''); setOrganizationAttempt(null); setOrganizationName('')
        setCustomers([]); setSelectedCustomerId(''); setCustomerName(''); setCustomerEmail(''); setCustomerPhone(''); setMemoryOperations([])
        setActiveCase(null); setCaseSubject(''); setInteraction(''); setInteractionAttempt(null); setMemories([]); setRecallState('idle')
      }
    } else {
      sessionUserIdRef.current = null
      activeOrganizationRef.current = ''
      setSession(null)
      setCloudReadiness(null)
      setOrganizations([])
      setOrganizationId('')
      setOrganizationAttempt(null)
      setOrganizationName('')
      setCustomers([])
      setSelectedCustomerId('')
      setCustomerName(''); setCustomerEmail(''); setCustomerPhone('')
      setMemoryOperations([])
      setActiveCase(null); setCaseSubject('')
      setInteraction(''); setInteractionAttempt(null)
      setMemories([]); setRecallState('idle')
      recallRequestRef.current += 1
    }
  }, [loadOrganizations])

  useEffect(() => {
    let active = true
    void (async () => {
      try { await loadSession() }
      catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Cloud session could not be checked.') }
      finally { if (active) setAuthChecked(true) }
    })()
    return () => { active = false }
  }, [loadSession])

  useEffect(() => {
    let active = true
    if (!organizationId || cloudReadiness?.schemaReady !== true) {
      setCustomers([]); setSelectedCustomerId(''); setMemoryOperations([])
      return () => { active = false }
    }
    void loadCustomers(organizationId, () => active).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Customer records could not be loaded.') })
    void loadOperations(organizationId, () => active).catch(() => { if (active) setMemoryOperations([]) })
    return () => { active = false }
  }, [organizationId, cloudReadiness?.schemaReady, loadCustomers, loadOperations])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      const path = mode === 'sign-in' ? '/api/auth/sign-in' : '/api/auth/sign-up'
      const result = await apiRequest(path, { method: 'POST', body: JSON.stringify({ email, password, ...(mode === 'sign-up' ? { displayName } : {}) }) })
      if (result.confirmationRequired === true) {
        setNotice('Account created. Confirm your email, then sign in to continue.')
        setMode('sign-in'); setPassword('')
        return
      }
      await loadSession()
      setPassword('')
      setNotice(mode === 'sign-in' ? 'Secure cloud session established.' : 'Account created and signed in.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Authentication failed.')
    } finally { setBusy(false) }
  }

  async function handleSignOut() {
    // Invalidate any in-flight session/readiness/membership responses immediately.
    sessionRequestRef.current += 1
    recallRequestRef.current += 1
    setBusy(true); setError(''); setNotice('')
    try {
      await apiRequest('/api/auth/sign-out', { method: 'POST', body: '{}' })
      recallRequestRef.current += 1
      sessionUserIdRef.current = null
      activeOrganizationRef.current = ''
      setSession(null); setOrganizations([]); setOrganizationId(''); setOrganizationAttempt(null); setOrganizationName('')
      setCustomers([]); setSelectedCustomerId(''); setCustomerName(''); setCustomerEmail(''); setCustomerPhone(''); setMemoryOperations([])
      setActiveCase(null); setCaseSubject(''); setInteraction(''); setMemories([]); setRecallState('idle')
      setCloudReadiness(null); setInteractionAttempt(null); setPassword(''); setRecallState('idle'); setNotice('Signed out. The local demo workspace remains available.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Sign out could not be completed.') }
    finally { setBusy(false) }
  }

  async function handleCreateOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const normalizedName = organizationName.trim()
      const idempotencyKey = organizationAttempt?.name === normalizedName ? organizationAttempt.idempotencyKey : crypto.randomUUID().replaceAll('-', '')
      setOrganizationAttempt({ name: normalizedName, idempotencyKey })
      const result = await apiRequest('/api/organizations', { method: 'POST', body: JSON.stringify({ name: normalizedName, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata', idempotencyKey }) })
      setOrganizationName('')
      setOrganizationAttempt(null)
      const list = await loadOrganizations()
      const createdId = typeof result.organizationId === 'string' ? result.organizationId : ''
      if (createdId && list.some((item) => item.id === createdId)) setOrganizationId(createdId)
      setNotice('Organisation created. You are its initial owner.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Organisation could not be created.') }
    finally { setBusy(false) }
  }

  async function handleCreateCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId) return
    setBusy(true); setError(''); setNotice('')
    try {
      await apiRequest('/api/customers', { method: 'POST', body: JSON.stringify({ organizationId, displayName: customerName, email: customerEmail, phone: customerPhone }) })
      setCustomerName(''); setCustomerEmail(''); setCustomerPhone('')
      await loadCustomers(organizationId)
      setNotice('Customer saved to the selected Neon organisation.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Customer could not be saved.') }
    finally { setBusy(false) }
  }

  async function handleCreateCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !selectedCustomer) return
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await apiRequest('/api/cases', { method: 'POST', body: JSON.stringify({ organizationId, customerId: selectedCustomer.id, subject: caseSubject, priority: casePriority, channel: 'email' }) })
      const nextCase = {
        ticketId: String(result.ticketId), conversationId: String(result.conversationId), ticketRef: String(result.ticketRef),
        customerId: selectedCustomer.id, subject: caseSubject.trim(),
      }
      recallRequestRef.current += 1
      setActiveCase(nextCase); setInteraction(''); setInteractionAttempt(null); setCaseSubject(''); setMemories([]); setRecallState('idle')
      setNotice(`Case ${nextCase.ticketRef} and its conversation were created atomically.`)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Case could not be created.') }
    finally { setBusy(false) }
  }

  async function handleRecordInteraction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!activeCase || !organizationId) return
    setBusy(true); setError(''); setNotice('')
    try {
      const idempotencyKey = interactionAttempt?.body === interaction ? interactionAttempt.idempotencyKey : crypto.randomUUID().replaceAll('-', '')
      setInteractionAttempt({ body: interaction, idempotencyKey })
      const result = await apiRequest('/api/interactions', { method: 'POST', body: JSON.stringify({
        organizationId, customerId: activeCase.customerId, ticketId: activeCase.ticketId,
        conversationId: activeCase.conversationId, message: interaction, idempotencyKey,
      }) })
      recallRequestRef.current += 1
      setInteraction(''); setInteractionAttempt(null); setMemories([]); setRecallState('idle')
      setNotice(typeof result.message === 'string' ? result.message : 'Interaction persisted and memory retention queued.')
      await loadOperations(organizationId)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Interaction could not be saved.') }
    finally { setBusy(false) }
  }

  async function handleRecall() {
    if (!selectedCustomer || !organizationId) return
    const requestId = ++recallRequestRef.current
    const customerId = selectedCustomer.id
    const requestedOrganizationId = organizationId
    setRecallState('loading'); setError(''); setMemories([])
    try {
      const query = `Retrieve historical customer support context for ${selectedCustomer.display_name}. Current open case: ${activeCase?.ticketRef ?? 'not selected'} ${activeCase?.subject ?? ''}. Include previous contact, commitments and troubleshooting attempts only when present in retained memory.`
      const result = await apiRequest('/api/continuity/recall', { method: 'POST', body: JSON.stringify({ organizationId: requestedOrganizationId, customerId, query }) })
      if (recallRequestRef.current !== requestId) return
      const items = Array.isArray(result.memories) ? result.memories as Array<{ id: string; text: string; type: string; sourceMessageId: string | null }> : []
      setMemories(items)
      setRecallState(result.status === 'recalled' ? 'recalled' : 'empty')
      setNotice(items.length ? `Retrieved ${items.length} customer-scoped Hindsight memories.` : 'Hindsight returned no matching customer memories. No example memories were substituted.')
    } catch (cause) {
      if (recallRequestRef.current !== requestId) return
      setRecallState('unavailable')
      setError(cause instanceof Error ? cause.message : 'Hindsight recall is unavailable.')
    }
  }

  async function refreshCloudState() {
    setBusy(true); setError('')
    try {
      await loadSession()
      setNotice('Cloud session and deployment readiness refreshed.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Cloud state could not be refreshed.') }
    finally { setBusy(false) }
  }

  if (!authChecked) return <section className="cloud-panel"><div className="cloud-panel-loading"><LoaderCircle size={18} className="cloud-spin" /> Checking secure cloud session…</div></section>

  if (!session) {
    return <section className="cloud-panel">
    <div className="cloud-hero"><div className="cloud-hero-icon"><Cloud size={22} /></div><div><span className="eyebrow-small">NEON AUTH · SERVER-VERIFIED SESSION</span><h3>Connect your organisation</h3><p>Sign in to access tenant-scoped customer records and the real memory-retention workflow. Credentials and tokens stay on the server; the browser receives only an HttpOnly session cookie.</p></div></div>
    <div className="cloud-demo-boundary"><ShieldCheck size={17} /><div><strong>Two separate data modes</strong><p>Your existing 13 workspaces remain a clearly labelled local demo. This panel operates on authenticated Neon records. Signing in does not silently relabel local sample records as cloud-backed production data.</p></div></div>
    <form className="cloud-auth-form" onSubmit={handleAuth}>
      {mode === 'sign-up' && <Field label="Your name"><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" required minLength={2} maxLength={120} placeholder="Full name" /></Field>}
      <Field label="Work email"><input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required maxLength={254} placeholder="you@company.com" /></Field>
      <Field label="Password"><input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} required minLength={mode === 'sign-in' ? 8 : 10} maxLength={1_024} placeholder={mode === 'sign-in' ? 'Your account password' : 'At least 10 characters'} /></Field>
      <div className="cloud-auth-actions"><button className="workspace-primary" type="submit" disabled={busy}>{busy ? <LoaderCircle className="cloud-spin" size={15} /> : mode === 'sign-in' ? <LogIn size={15} /> : <UserRound size={15} />}{mode === 'sign-in' ? 'Sign in securely' : 'Create account'}</button><button className="workspace-secondary" type="button" disabled={busy} onClick={() => { setMode((value) => value === 'sign-in' ? 'sign-up' : 'sign-in'); setError(''); setNotice('') }}>{mode === 'sign-in' ? 'Create account' : 'Back to sign in'}</button></div>
    </form>
    <p className="cloud-footnote"><KeyRound size={13} /> Requires Neon Auth and Neon Data API must be configured on the same database branch. Email verification follows that branch's Neon Auth settings.</p>
    {error && <p className="cloud-alert error" role="alert"><AlertCircle size={15} />{error}</p>}{notice && <p className="cloud-alert success" role="status"><CheckCircle2 size={15} />{notice}</p>}
    </section>
  }

  return <section className="cloud-panel">
    <div className="cloud-connected-head"><div className="cloud-hero"><div className="cloud-hero-icon success"><ShieldCheck size={22} /></div><div><span className="eyebrow-small">AUTHENTICATED CLOUD WORKSPACE</span><h3>{session.displayName || session.email || 'Signed-in operator'}</h3><p>{session.email || session.id} · Session verified by Neon Auth</p></div></div><div className="cloud-head-actions"><button type="button" className="workspace-secondary" onClick={() => void refreshCloudState()} disabled={busy}><RefreshCw size={14} /> Refresh</button><button type="button" className="workspace-secondary" onClick={() => void handleSignOut()} disabled={busy}><LogOut size={14} /> Sign out</button></div></div>
    <div className="cloud-status-strip"><span><i /> Secure session active</span><span className={cloudReadiness?.schemaReady ? 'is-ready' : 'is-warning'}><Database size={13} /> {cloudReadiness?.schemaReady ? 'Tenant schema ready' : 'Schema setup required'}</span><span className={cloudReadiness?.rlsReady ? 'is-ready' : 'is-warning'}><ShieldCheck size={13} /> {cloudReadiness?.rlsReady ? 'RLS enabled on tenant tables' : 'RLS not verified'}</span></div>

    <div className="cloud-health-grid" aria-label="Cloud integration readiness">
      <span className={cloudReadiness?.integrations.neonAdminDatabase ? 'ready' : 'missing'}><i /> Server database connection {cloudReadiness?.integrations.neonAdminDatabase ? 'configured' : 'missing'}</span>
      <span className={cloudReadiness?.integrations.hindsightCredentials ? 'ready' : 'missing'}><i /> Hindsight {cloudReadiness?.integrations.hindsightCredentials ? 'credentials configured' : 'not configured'}</span>
      <span className={cloudReadiness?.integrations.memoryWorkerToken ? 'ready' : 'missing'}><i /> Memory worker token {cloudReadiness?.integrations.memoryWorkerToken ? 'configured' : 'missing'}</span>
      <span className={cloudReadiness?.integrations.geminiApiKey && cloudReadiness.integrations.geminiModelConfigured ? 'ready' : 'missing'}><i /> Gemini {cloudReadiness?.integrations.geminiApiKey && cloudReadiness.integrations.geminiModelConfigured ? 'server settings present' : 'settings incomplete'}</span>
    </div>

    {cloudReadiness?.schemaReady !== true ? <div className="cloud-setup-required" role="status"><div className="cloud-setup-icon"><Database size={20} /></div><div><strong>Deploy the RecallIQ database foundation</strong><p>{cloudReadiness?.schemaProbeAvailable ? 'The authenticated readiness probe found missing tenant tables, functions or RLS. Apply the ordered SQL migrations before creating cloud records.' : 'The readiness probe is not available. Apply the ordered SQL migrations, then refresh this panel to verify the schema.'}</p><ol><li>Confirm the app is connected to the intended production Neon branch.</li><li>Review <code>neon/migrations/003_tenant_rls_policies.sql</code> and <code>neon/migrations/004_neon_recalliq_application_security.sql</code>.</li><li>Compare the production schema with the reviewed Neon migration before making further changes. Do not rerun SQL blindly; verify the database snapshot and tenant-isolation tests.</li></ol><small>This source package does not contain the original baseline migration files. The Neon preview migration is separate from production; production rollout still requires a reviewed migration and acceptance tests. Keep browser-local demo workspaces separate from cloud records.</small></div></div> : organizations.length === 0 ? <form className="cloud-onboard-form" onSubmit={handleCreateOrganization}><div><Building2 size={19} /><div><strong>Create your first organisation</strong><p>Your account has no active organisation yet. Creating one provisions owner membership, audit history and private Hindsight routing in an atomic, retry-safe database transaction.</p></div></div><Field label="Organisation name"><input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} required minLength={2} maxLength={160} placeholder="Example Support Team" /></Field><button className="workspace-primary" type="submit" disabled={busy || organizationName.trim().length < 2}><Plus size={14} /> Create organisation</button>{cloudReadiness?.integrations.neonAdminDatabase !== true && <p className="cloud-alert neutral" role="status">Organisation, owner membership, audit record and private Hindsight routing are committed together by an authenticated database function. The server-side database connection is only used for allowlisted background and maintenance operations.</p>}</form> : <div className="cloud-org-content">
      <div className="cloud-org-row"><Field label="Active organisation"><select value={organizationId} disabled={busy} onChange={(event) => { recallRequestRef.current += 1; activeOrganizationRef.current = event.target.value; setOrganizationId(event.target.value); setCustomers([]); setSelectedCustomerId(''); setCustomerName(''); setCustomerEmail(''); setCustomerPhone(''); setMemoryOperations([]); setActiveCase(null); setCaseSubject(''); setInteraction(''); setInteractionAttempt(null); setMemories([]); setRecallState('idle') }}>{organizations.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}</select></Field><span className="cloud-role-chip">{selectedOrganization?.role ?? 'member'}</span></div>
      <div className="cloud-section-heading"><div><span className="eyebrow-small">AUTHORITATIVE CUSTOMER DIRECTORY</span><h4>Cloud customers <small>{customers.length}</small></h4></div><span className="cloud-source-label"><Database size={12} /> Neon</span></div>
      <form className="cloud-create-customer" onSubmit={handleCreateCustomer}><Field label="Customer name"><input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required minLength={1} maxLength={160} placeholder="Customer or company" /></Field><Field label="Email"><input value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} type="email" maxLength={254} placeholder="Optional contact email" /></Field><Field label="Phone"><input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} maxLength={40} placeholder="Optional phone" /></Field><button className="workspace-primary" type="submit" disabled={busy || !customerName.trim()}><Plus size={14} /> Add customer</button></form>
      <div className="cloud-customer-list" aria-label="Cloud customer records">{customers.length ? customers.map((customer) => <button type="button" key={customer.id} className={`cloud-customer-row ${selectedCustomerId === customer.id ? 'selected' : ''}`} disabled={busy} onClick={() => { recallRequestRef.current += 1; setSelectedCustomerId(customer.id); setActiveCase(null); setCaseSubject(''); setInteraction(''); setInteractionAttempt(null); setMemories([]); setRecallState('idle') }}><span className="cloud-customer-avatar">{customer.display_name.trim().slice(0, 1).toUpperCase()}</span><span className="cloud-customer-copy"><strong>{customer.display_name}</strong><small>{customer.email || 'No email supplied'} · Added {new Date(customer.created_at).toLocaleDateString()}</small></span><span className="cloud-customer-select">{selectedCustomerId === customer.id ? 'Selected' : 'Open'}</span></button>) : <div className="cloud-empty"><Users size={19} /><strong>No cloud customers yet</strong><p>Add a customer to begin a real authenticated continuity workflow.</p></div>}</div>

      {selectedCustomer && <div className="cloud-workflow-block"><div className="cloud-section-heading"><div><span className="eyebrow-small">CUSTOMER CONTINUITY JOURNEY</span><h4>{selectedCustomer.display_name}</h4></div><span className="cloud-source-label"><ShieldCheck size={12} /> Tenant-scoped</span></div>
        {!activeCase ? <form className="cloud-create-case" onSubmit={handleCreateCase}><Field label="New support case"><input value={caseSubject} onChange={(event) => setCaseSubject(event.target.value)} minLength={3} maxLength={240} required placeholder="Describe the customer's issue" /></Field><Field label="Priority"><select value={casePriority} onChange={(event) => setCasePriority(event.target.value)}><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></Field><button className="workspace-primary" type="submit" disabled={busy || caseSubject.trim().length < 3}><Plus size={14} /> Create support case</button></form> : <div className="cloud-active-case"><div><span className="eyebrow-small">ACTIVE CLOUD CASE</span><strong>{activeCase.ticketRef} · {activeCase.subject}</strong><small>Ticket and conversation records are persisted in PostgreSQL.</small></div><button type="button" className="workspace-secondary" disabled={busy} onClick={() => { recallRequestRef.current += 1; setActiveCase(null); setInteractionAttempt(null); setInteraction(''); setMemories([]); setRecallState('idle') }}>New case</button></div>}
        {activeCase && <form className="cloud-interaction-form" onSubmit={handleRecordInteraction}><Field label="Record support interaction"><textarea value={interaction} onChange={(event) => setInteraction(event.target.value)} required minLength={1} maxLength={10_000} rows={3} placeholder="Record the agent interaction or customer context. Avoid unnecessary sensitive information." /></Field><button className="workspace-primary" type="submit" disabled={busy || !interaction.trim()}><MessageSquare size={14} /> Save interaction + queue Hindsight retention</button>{interactionAttempt?.body === interaction && <small className="cloud-retry-note">A retry will reuse the same idempotency key to avoid duplicate messages.</small>}</form>}
        <div className="cloud-memory-toolbar"><div><strong>Memory operation history</strong><small>Only provider-confirmed completion is shown as succeeded.</small></div><button className="workspace-secondary" type="button" onClick={() => void loadOperations(organizationId).catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not refresh memory operations.'))} disabled={busy || !organizationId}><RotateCw size={13} /> Refresh status</button></div>
        {memoryOperations.length ? <div className="cloud-operation-list">{memoryOperations.slice(0, 8).map((operation) => <article key={operation.id} className="cloud-operation-row"><div><strong>{operation.operation_type} · {operation.source_type}</strong><small>{operation.id.slice(0, 8)}… · {new Date(operation.created_at).toLocaleString()}</small>{operation.last_error_code && <small className="cloud-operation-error">{operation.last_error_code}</small>}</div><OperationStatus status={operation.status} /></article>)}</div> : <p className="cloud-empty-inline">No memory operations are recorded for this organisation yet.</p>}
        <div className="cloud-recall-panel"><div><strong><Workflow size={15} /> Recall customer history</strong><p>Calls the real tenant-routed Hindsight recall API. It never fills an empty provider response with sample memories.</p></div><button type="button" className="workspace-secondary" onClick={() => void handleRecall()} disabled={recallState === 'loading' || cloudReadiness?.integrations.hindsightCredentials !== true}>{recallState === 'loading' ? <LoaderCircle className="cloud-spin" size={14} /> : <ArrowDownToLine size={14} />} Recall memories</button></div>
        {cloudReadiness?.integrations.hindsightCredentials !== true && <p className="cloud-alert neutral" role="status">Hindsight tenant memory is disabled or not fully configured. The live assistant can still answer from current authorised case evidence; historical recall is unavailable until the feature is enabled and configured server-side.</p>}{cloudReadiness?.integrations.memoryWorkerToken !== true && <p className="cloud-alert neutral" role="status">The private memory worker token is not configured. Saved interactions can remain in the durable outbox but cannot be processed by the scheduled worker.</p>}{cloudReadiness?.workerScheduling === 'not_verifiable_from_application_environment' && <p className="cloud-alert neutral" role="status">Worker scheduling cannot be verified from application settings. Configure and test a private scheduler for /api/internal/hindsight-worker.</p>}
        {recallState === 'empty' && <p className="cloud-alert neutral" role="status">Hindsight returned no matching memories for this customer. Record an interaction and ensure the private worker is scheduled.</p>}
        {recallState === 'unavailable' && <p className="cloud-alert error" role="alert">Hindsight recall is not available. Check the provider configuration, bank mapping and service status.</p>}
        {memories.length > 0 && <div className="cloud-memory-results">{memories.map((memory) => <article key={memory.id}><span>{memory.type}</span><p>{memory.text}</p><small>{memory.sourceMessageId ? `Source message ${memory.sourceMessageId}` : 'Provider memory · no source message ID returned'}</small></article>)}</div>}
      </div>}
    </div>}
    {error && <p className="cloud-alert error" role="alert"><AlertCircle size={15} />{error}</p>}{notice && <p className="cloud-alert success" role="status"><CheckCircle2 size={15} />{notice}</p>}
  </section>
}
