'use client'

import { useMemo, useState } from 'react'

import { downloadCsv } from '@/lib/csv'
import { deriveWorkspaceMetrics, getRecordProofLevel, isActiveConflictRecord, isNeedsReviewRecord } from '@/lib/metrics'
import { getCommitmentTiming } from '@/lib/commitment-logic'
import { isCommitmentApprovalPending } from '@/lib/commitment-approval'

import { getDemoAssistantReply } from '@/lib/demo-assistant'
import { deriveEvidenceCoverage, deriveOwnerWorkload, deriveRecordActivitySeries } from '@/lib/analytics'
import { formatAuditTimestamp } from '@/lib/audit'

import { ProofDistributionChart } from '@/components/charts/proof-distribution-chart'

import { evaluateMemoryImpact, isMemoryRelevantToScenario, isMemoryScenarioScoped, type MemoryImpactEvaluation, type MemoryImpactMemory } from '@/lib/memory-impact'
import { useDemoData } from '@/components/demo-data-provider'
import { Activity, AlertTriangle, AudioLines, BookOpenCheck, CheckCircle2, ChevronRight, Download, FileCheck2, Headphones, KeyRound, Link2, MessageSquareText, Play, RotateCcw, Search, Send, ShieldCheck, Upload, Sparkles, UsersRound, Volume2, X } from 'lucide-react'

import { Status, MetricStrip, Timeline, Panel, ModuleToolbar } from './shared'

export function CopilotWorkspace() {
  const { customers, records, commitments } = useDemoData()
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const reviewable = records.filter((record) => getRecordProofLevel(record) < 4 || isNeedsReviewRecord(record))
  const activeCustomer = customers[0]
  const relatedRecords = activeCustomer ? records.filter((record) => record.customer === activeCustomer.name).slice(0, 3) : records.slice(0, 3)
  const evidenceCount = records.filter((record) => getRecordProofLevel(record) >= 2 || Boolean(record.sources?.length)).length

  async function ask(value: string) {
    const prompt = value.trim()
    if (!prompt || loading) return
    setQuestion(prompt)
    setLoading(true)
    setAnswer('')
    try {
      setAnswer(await getDemoAssistantReply(prompt, [{ role: 'user', content: prompt }], { customers, records, commitments }))
    } catch {
      setAnswer('The local demonstration response could not be prepared. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return <div className="copilot-layout">
    <section className="workspace-card copilot-chat">
      <div className="copilot-heading"><div><span className="eyebrow-small">LOCAL DEMONSTRATION ASSISTANT</span><h2>Ask about the sample workspace</h2><p>Responses are generated from fictional frontend records; no live AI service is connected.</p></div><Status tone="brass">Demo context</Status></div>
      <div className="copilot-answer"><div className="copilot-avatar"><Sparkles size={15} /></div><div><strong>HEILOS IQ</strong><p>{answer || 'I can help trace customer history, surface commitments, compare evidence and summarize case activity. Choose a prompt or ask a question to begin.'}</p>{answer && <div className="source-chips"><button type="button" onClick={() => ask('Summarize case history for the first sample customer')}><Link2 size={12} /> Case records</button><button type="button" onClick={() => ask('Find overdue promises in the ledger')}><Link2 size={12} /> Promise ledger · {commitments.filter((item) => getCommitmentTiming(item) === 'overdue').length} overdue</button><button type="button" onClick={() => ask('Summarize the customer conversation history')}><Link2 size={12} /> Customer context · {customers.length} profiles</button></div>}</div></div>
      {loading && <p className="loading-note" role="status">Reviewing shared sample context…</p>}
      <div className="suggestion-grid">{['What needs attention today?', 'Find overdue promises', 'Which outcomes still need evidence?', 'Explain the active contradiction'].map((item) => <button key={item} type="button" onClick={() => ask(item)}>{item}<ChevronRight size={13} /></button>)}</div>
      <form className="copilot-composer" onSubmit={(event) => { event.preventDefault(); void ask(question) }}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about a customer or case..." aria-label="Ask HEILOS IQ Copilot" /><button className="workspace-primary" type="submit" aria-label="Ask question" disabled={loading || !question.trim()}><Send size={14} /></button></form>
    </section>
    <aside className="workspace-stack">
      <Panel title="Context in use" hint="Current shared demonstration records"><div className="source-list"><span><MessageSquareText size={14} /> {records.length} case records</span><span><BookOpenCheck size={14} /> {commitments.length} commitments</span><span><FileCheck2 size={14} /> {evidenceCount} evidence-linked records</span><span><UsersRound size={14} /> {customers.length} customer profiles</span><span><ShieldCheck size={14} /> {reviewable.length} records need review or stronger proof</span></div></Panel>
      <Panel title="Example analysis history" hint="Fictional entries illustrating a future session timeline"><Timeline entries={[{ time: 'Today · 9:42 AM', title: 'Delivery risk summary', detail: 'Marlow & Finch · sample analysis.' }, { time: 'Yesterday · 3:18 PM', title: 'Evidence gap review', detail: 'Northstar Supply · example review.' }, { time: 'Dec 17 · 11:06 AM', title: 'Customer history brief', detail: 'Sable House · sample summary.' }]} /></Panel>
      <Panel title="Related cases" hint={activeCustomer ? `Records linked to ${activeCustomer.name}` : 'Recent shared records'}><div className="connected-record-list">{relatedRecords.map((record) => <div className="connected-record" key={record.id}><span className="record-type">{record.id} · {record.status.toUpperCase()}</span><strong>{record.title}</strong><small>{record.customer} · {record.owner} · proof level {getRecordProofLevel(record)}</small><Status tone={record.tone}>{record.status}</Status></div>)}{relatedRecords.length === 0 && <p className="workspace-note">No related case records are available yet.</p>}</div></Panel>
    </aside>
  </div>
}
export function MemoryLabWorkspace({ onNavigate }: { onNavigate: (module: string) => void }) {
  const { customers, records, commitments } = useDemoData()
  const [accessToken, setAccessToken] = useState('')
  const [connection, setConnection] = useState<'unchecked' | 'connected' | 'unavailable'>('unchecked')
  const [bankName, setBankName] = useState('')
  const [busy, setBusy] = useState<'status' | 'retain' | 'recall' | null>(null)
  const [retained, setRetained] = useState(false)
  const [followUpSessionStarted, setFollowUpSessionStarted] = useState(false)
  const [memories, setMemories] = useState<MemoryImpactMemory[]>([])
  const [evaluation, setEvaluation] = useState<MemoryImpactEvaluation | null>(null)
  const [providerLatencyMs, setProviderLatencyMs] = useState<number | null>(null)
  const [providerSuppressedCount, setProviderSuppressedCount] = useState(0)
  const [providerInvalidCount, setProviderInvalidCount] = useState(0)
  const [providerTruncatedCount, setProviderTruncatedCount] = useState(0)
  const [notice, setNotice] = useState('Add the operator token, test the provider, retain the fixed scenario, then run a new recall for the comparison.')
  const [history, setHistory] = useState<Array<{ at: string; count: number; latency: number; hindsightCoverage: number; combinedCoverage: number }>>([])
  const [reviewRating, setReviewRating] = useState<number | null>(null)

  async function runProviderAction(action: 'status' | 'retain' | 'recall') {
    if (!accessToken.trim() || busy) return
    if (action === 'recall' && !followUpSessionStarted) return
    setBusy(action)
    if (action === 'recall') {
      // Never leave an older evaluation visible while a new provider request is in flight.
      // If the new request fails, stale customer-memory content must not look current.
      setEvaluation(null)
      setMemories([])
      setProviderLatencyMs(null)
      setProviderSuppressedCount(0)
      setProviderInvalidCount(0)
      setProviderTruncatedCount(0)
      setReviewRating(null)
    }
    const startedAt = performance.now()
    setNotice(action === 'status' ? 'Checking the configured Hindsight bank…' : action === 'retain' ? 'Retaining the fixed synthetic interaction with Hindsight…' : 'Requesting a fresh Hindsight recall after the follow-up session reset…')
    try {
      const response = await fetch('/api/hindsight-demo', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken.trim()}` },
        body: JSON.stringify({ action }),
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        throw new Error(response.status === 404
          ? 'The Hindsight backend endpoint is not included in this frontend-only package. Implement POST /api/hindsight-demo using docs/FRONTEND-API-CONTRACT.md.'
          : `The Hindsight service returned a non-JSON response (HTTP ${response.status}).`)
      }
      const payload: unknown = await response.json()
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error(`Hindsight returned an unreadable response (HTTP ${response.status}).`)
      const result = payload as Record<string, unknown>
      if (!response.ok || result.ok !== true) {
        const message = typeof result.error === 'string' ? result.error : `Hindsight request failed with HTTP ${response.status}.`
        if (action === 'status') setConnection('unavailable')
        if (action === 'retain') setRetained(false)
        setNotice(message)
        return
      }
      if (action === 'status') {
        setConnection('connected')
        setBankName(typeof result.bankName === 'string' ? result.bankName : 'Configured demo bank')
        setNotice('Hindsight provider responded successfully. This confirms connectivity, not customer-specific retrieval.')
      } else if (action === 'retain') {
        setRetained(true)
        setFollowUpSessionStarted(false)
        setEvaluation(null)
        setMemories([])
        setProviderLatencyMs(null)
        setProviderSuppressedCount(0)
        setProviderInvalidCount(0)
        setProviderTruncatedCount(0)
        setReviewRating(null)
        setNotice('The synchronous Hindsight retain call completed for the fixed synthetic scenario. Run recall separately to create the evaluation evidence.')
      } else {
        const providerLatency = Math.max(0, Math.round(performance.now() - startedAt))
        const returned = Array.isArray(result.memories) ? result.memories : []
        const cleanMemories = returned.flatMap((item) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return []
          const memory = item as Record<string, unknown>
          if (typeof memory.text !== 'string' || !memory.text.trim() || typeof memory.id !== 'string' || !memory.id.trim()) return []
          if (typeof memory.type !== 'string' || !['world', 'experience', 'observation'].includes(memory.type)) return []
          return [{ id: memory.id.slice(0, 160), type: memory.type, text: memory.text.slice(0, 1_800), scopeVerified: memory.scopeVerified === true }]
        })
        setMemories(cleanMemories)
        setProviderLatencyMs(providerLatency)
        const readCount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
        const suppressedCount = readCount(result.suppressedOutOfScopeCount)
        const invalidCount = readCount(result.suppressedInvalidResultCount)
        const truncatedCount = readCount(result.omittedByResultLimitCount)
        setProviderSuppressedCount(suppressedCount)
        setProviderInvalidCount(invalidCount)
        setProviderTruncatedCount(truncatedCount)
        const customer = customers.find((item) => item.name === 'Marlow & Finch') ?? null
        const report = evaluateMemoryImpact({ memories: cleanMemories, customer, records, commitments })
        setEvaluation(report)
        setHistory((current) => [{ at: new Date().toISOString(), count: cleanMemories.length, latency: providerLatency, hindsightCoverage: report.arms[1].coveragePercent, combinedCoverage: report.arms[2].coveragePercent }, ...current].slice(0, 5))
        setReviewRating(null)
        const suppressionSummary = `${suppressedCount} out-of-scope, ${invalidCount} malformed and ${truncatedCount} additional result(s) omitted by the display limit.`
        setNotice(cleanMemories.length
          ? `Fresh provider recall returned ${cleanMemories.length} validated result(s); ${suppressionSummary} The comparison below scores additional historical facts, not prompt-known fields or model quality.`
          : `Hindsight returned no displayable memories. ${suppressionSummary} The empty provider result is preserved; no synthetic memory was substituted.`)
      }
    } catch (error) {
      if (action === 'status') setConnection('unavailable')
      if (action === 'retain') setRetained(false)
      setNotice(error instanceof Error ? error.message : 'The Hindsight application endpoint could not be reached.')
    } finally {
      setBusy(null)
    }
  }

  function startFollowUpSession() {
    if (!retained || busy) return
    setMemories([])
    setEvaluation(null)
    setProviderLatencyMs(null)
    setProviderSuppressedCount(0)
    setProviderInvalidCount(0)
    setProviderTruncatedCount(0)
    setReviewRating(null)
    setFollowUpSessionStarted(true)
    setNotice('A fresh follow-up evaluation state has started. Provider-side memory remains in Hindsight; this is a new evaluation state, not a separate authenticated user session.')
  }

  return <div className="workspace-stack memory-impact-workspace">
    <section className="workspace-card memory-impact-intro">
      <div><span className="eyebrow-small">CONTROLLED RETRIEVAL EVALUATION · FIXED SYNTHETIC SCENARIO</span><h2>Does long-term memory restore the missing context?</h2><p>One customer question is evaluated under three evidence conditions. The Hindsight arms run only after a real provider recall; empty results remain empty.</p></div>
      <div className="memory-impact-scenario"><strong>MF-DELIVERY-042</strong><span>“Will replacement shipment 8831 arrive before our receiving team leaves Friday?”</span><small>Marlow &amp; Finch · Case RI-2048</small></div>
    </section>

    <section className="workspace-card memory-impact-provider">
      <div className="workspace-section-title"><div><h2>Hindsight provider setup</h2><p>The token stays in component memory and is sent only to the same-origin server endpoint. It is not written to browser storage. The follow-up control resets this lab state; it does not create a separate login session.</p></div><Status tone={connection === 'connected' ? 'sage' : connection === 'unavailable' ? 'copper' : 'neutral'}>{connection === 'connected' ? `Connected · ${bankName}` : connection === 'unavailable' ? 'Unavailable / not verified' : 'Not checked'}</Status></div>
      <label className="hindsight-token-field"><span><KeyRound size={14} /> Demo operator access token</span><input type="password" autoComplete="off" spellCheck={false} value={accessToken} onChange={(event) => { setAccessToken(event.target.value); setConnection('unchecked'); setRetained(false); setFollowUpSessionStarted(false); setMemories([]); setEvaluation(null); setProviderLatencyMs(null); setProviderSuppressedCount(0); setProviderInvalidCount(0); setProviderTruncatedCount(0); setReviewRating(null); setNotice('Access token changed. Retest the provider and retain the fixed scenario again before starting a follow-up evaluation.') }} placeholder="Paste HINDSIGHT_DEMO_ACCESS_TOKEN" aria-label="Hindsight demo access token for Memory Impact Lab" /></label>
      <div className="hindsight-notice" role="status"><ShieldCheck size={15} /><span>{notice}</span></div>
      <div className="memory-impact-actions">
        <button className="workspace-secondary" type="button" onClick={() => void runProviderAction('status')} disabled={!accessToken.trim() || busy !== null}><Activity size={14} />{busy === 'status' ? 'Checking…' : 'Test connection'}</button>
        <button className="workspace-primary" type="button" onClick={() => void runProviderAction('retain')} disabled={!accessToken.trim() || busy !== null}><Upload size={14} />{busy === 'retain' ? 'Retaining…' : 'Retain fixed scenario'}</button>
        <button className="workspace-secondary" type="button" onClick={startFollowUpSession} disabled={!retained || busy !== null}><RotateCcw size={14} />Start follow-up session</button>
        <button className="workspace-secondary" type="button" onClick={() => void runProviderAction('recall')} disabled={!accessToken.trim() || busy !== null || !retained || !followUpSessionStarted}><Search size={14} />{busy === 'recall' ? 'Recalling…' : 'Recall & evaluate'}</button>
        <span className={`memory-retain-state ${retained && followUpSessionStarted ? 'complete' : ''}`}>{!retained ? 'Retain required' : followUpSessionStarted ? 'Follow-up session ready' : 'Start a follow-up session to recall'}</span>
      </div>
    </section>

    <div className="memory-impact-arm-grid">
      {evaluation ? evaluation.arms.map((arm, index) => <article className={`workspace-card memory-impact-arm memory-impact-arm-${index + 1}`} key={arm.id}>
        <div className="memory-impact-arm-head"><div><span className="eyebrow-small">COMPARISON ARM {String.fromCharCode(65 + index)}</span><h3>{arm.title}</h3></div><strong>{arm.coveragePercent}%</strong></div>
        <div className="memory-impact-progress" role="img" aria-label={`${arm.coveragePercent} percent of the ${arm.totalFacts} ground-truth fields were matched`}><span style={{ width: `${arm.coveragePercent}%` }} /></div>
        <p className="memory-impact-count">{arm.matchedFacts} of {arm.totalFacts} benchmark fields surfaced</p>
        <p className="memory-impact-summary">{arm.summary}</p>
        <div className="memory-impact-facts">{arm.facts.map((fact) => <div className="memory-impact-fact" key={fact.key}><span className={fact.matched ? 'matched' : 'missing'}>{fact.matched ? <CheckCircle2 size={13} /> : <X size={13} />}</span><div><strong>{fact.label}</strong><small>{fact.matched ? fact.expected : 'Not found in this evidence condition'}</small>{fact.evidence.slice(0, 1).map((excerpt, evidenceIndex) => <p key={`${fact.key}-${evidenceIndex}`}>{excerpt.slice(0, 220)}{excerpt.length > 220 ? '…' : ''}</p>)}</div><Status tone={fact.matched ? (fact.matchedBy.includes('Hindsight') ? 'sage' : 'brass') : 'neutral'}>{fact.matchedBy}</Status></div>)}</div>
        <p className="memory-impact-boundary">{arm.boundary}</p>
      </article>) : <>
        <article className="workspace-card memory-impact-arm"><div className="memory-impact-arm-head"><div><span className="eyebrow-small">ARM A</span><h3>Current message only</h3></div><strong>—</strong></div><p className="memory-impact-summary">The current question alone does not establish the shipment’s live status. A careful agent should ask for the current carrier scan before giving an ETA.</p><Status tone="sage">Baseline definition ready</Status></article>
        <article className="workspace-card memory-impact-arm"><div className="memory-impact-arm-head"><div><span className="eyebrow-small">ARM B</span><h3>Hindsight memory</h3></div><strong>—</strong></div><p className="memory-impact-summary">Waiting for actual Hindsight retain and later recall. Only new historical facts—not the shipment number already in the prompt—can count as useful memory. No memory excerpts or scores are pre-filled.</p><Status tone="neutral">Provider evidence required</Status></article>
        <article className="workspace-card memory-impact-arm"><div className="memory-impact-arm-head"><div><span className="eyebrow-small">ARM C</span><h3>Hindsight + structured context</h3></div><strong>—</strong></div><p className="memory-impact-summary">Waiting for Hindsight recall. The combined arm will add only matching local sample records. Shipment 8831 is already in the current question, so it cannot alone count as useful historical recall.</p><Status tone="neutral">Provider evidence required</Status></article>
      </>}
    </div>

    {evaluation && <>
      <section className="workspace-columns">
        <Panel title="Actual provider memory evidence" hint={`${evaluation.memoryCount} Hindsight result(s) · recall request latency ${providerLatencyMs ?? '—'} ms`}>
          {memories.length ? memories.map((memory, index) => {
            const scoped = isMemoryScenarioScoped(memory)
            const relevant = isMemoryRelevantToScenario(memory)
            return <article className="memory-provider-evidence" key={`${memory.id ?? index}-${index}`}>
              <div>
                <Status tone={relevant ? 'sage' : 'neutral'}>{relevant ? 'Scenario scope verified · benchmark fact added' : scoped ? 'Scope verified · no new history' : 'Suppressed · provider scope not verified'}</Status>
                <small>{memory.type} · {scoped ? (memory.id ?? `Result ${index + 1} · provider ID not supplied`) : 'provider result identifier withheld'}</small>
              </div>
              <p>{scoped ? memory.text : 'Content withheld because the exact synthetic dataset, customer, case and strict tags were not verified.'}</p>
            </article>
          }) : <div className="workspace-empty-state"><Search size={20} /><strong>No scope-verified memories returned</strong><span>The provider response was empty or every result failed the synthetic scenario scope check. No unverified memory content is displayed.</span></div>}
        </Panel>
        <Panel title="Run metadata & human review" hint="Session-only benchmark record; not persisted to a production database">
          <div className="memory-impact-meta"><span>Scenario</span><strong>{evaluation.scenarioId}</strong><span>Displayed provider memories</span><strong>{evaluation.memoryCount}</strong><span>Scope-verified memories</span><strong>{evaluation.arms[1].scenarioScopedMemoryCount}</strong><span>Relevant memories</span><strong>{evaluation.arms[1].relevantMemoryCount}</strong><span>Out-of-scope results withheld</span><strong>{providerSuppressedCount + evaluation.arms[1].outOfScopeMemoryCount}</strong><span>Malformed provider results withheld</span><strong>{providerInvalidCount}</strong><span>Additional valid results beyond display limit</span><strong>{providerTruncatedCount}</strong><span>In-scope but no new history</span><strong>{evaluation.arms[1].insufficientMemoryCount}</strong><span>Relevance precision</span><strong>{evaluation.arms[1].relevancePrecisionPercent === null ? '—' : `${evaluation.arms[1].relevancePrecisionPercent}%`}</strong><span>Recall latency</span><strong>{providerLatencyMs ?? '—'} ms</strong><span>Hindsight coverage</span><strong>{evaluation.arms[1].coveragePercent}%</strong><span>Combined coverage</span><strong>{evaluation.arms[2].coveragePercent}%</strong></div>
          <div className="memory-human-review"><strong>Human usefulness rating</strong><p>Rate the continuity evidence packet, not the quality of a generated AI response.</p><div role="group" aria-label="Human usefulness rating">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" aria-pressed={reviewRating === rating} onClick={() => setReviewRating(rating)}>{rating}</button>)}</div><small>{reviewRating ? `Human rating recorded for this browser session: ${reviewRating}/5.` : 'No human rating recorded yet.'}</small></div>
        </Panel>
      </section>
      <Panel title="Evaluation methodology" hint="Reproducible field-coverage method and limitations"><ul className="workspace-note-list">{evaluation.methodology.map((item) => <li key={item}>{item}</li>)}</ul></Panel>
    </>}

    <section className="workspace-card">
      <div className="workspace-section-title"><div><h2>Evaluation history</h2><p>Only actual recall requests in this browser session are listed.</p></div><Status tone="neutral">Session-only</Status></div>
      {history.length ? <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>RUN</th><th>MEMORIES</th><th>LATENCY</th><th>HINDSIGHT</th><th>COMBINED</th></tr></thead><tbody>{history.map((item, index) => <tr key={`${item.at}-${index}`}><td>{new Date(item.at).toLocaleTimeString()}</td><td>{item.count}</td><td>{item.latency} ms</td><td>{item.hindsightCoverage}%</td><td>{item.combinedCoverage}%</td></tr>)}</tbody></table></div> : <div className="workspace-empty-state"><Activity size={20} /><strong>No evaluation runs yet</strong><span>History appears only after the provider returns an actual recall response.</span></div>}
    </section>

    <div className="hindsight-lab-link"><div><span className="eyebrow-small">PRODUCTION DATA BOUNDARY</span><strong>The combined arm uses the fictional local workspace, not the live Neon database.</strong><small>The follow-up control clears the prior evaluation state and asks Hindsight for a fresh provider recall. The operator token remains in this component state; this is not proof of a separate authenticated customer session. To measure production continuity, connect authenticated Neon Postgres records and a real model-generation endpoint, then evaluate outputs against adjudicated ground truth.</small></div><button type="button" className="workspace-secondary" onClick={() => onNavigate('Memory explorer')}>Open Memory Explorer <ChevronRight size={14} /></button></div>
    <p className="workspace-note">This is an exact-pattern retrieval-coverage benchmark over eight fixed facts. It does not measure LLM accuracy, semantic relevance quality, unsupported-claim rate, reduced handle time or business impact. Hindsight memory contents come only from the successful provider response.</p>
  </div>
}

export function VoiceWorkspace() {
  const [playing, setPlaying] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [playNotice, setPlayNotice] = useState('')
  const transcripts = [
    ['Marlow & Finch · Delivery update', '08:42', 'Delivery promise detected', 'Reviewed'],
    ['Northstar Supply · Quality follow-up', '12:18', 'Inspection evidence requested', 'Ready'],
    ['Sable House · Carrier exception', '06:54', 'New ETA commitment', 'Ready'],
    ['Alder & Ash · Warranty review', '15:09', 'Policy conflict flagged', 'Needs review'],
  ] as const
  function previewTranscript(title: string) {
    if (playing === title) {
      window.speechSynthesis?.cancel()
      setPlaying('')
      return
    }
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      setPlayNotice('Speech playback is not supported in this browser. The transcript remains available below.')
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(`${title}. I’ll confirm the delivery window after the carrier posts the next scan. Please send the tracking update before our team closes on Friday.`)
    utterance.onend = () => setPlaying('')
    utterance.onerror = () => { setPlaying(''); setPlayNotice('The browser could not speak this sample transcript.') }
    setPlayNotice('Speaking a synthetic preview of the sample transcript. No original call recording is included.')
    setPlaying(title)
    window.speechSynthesis.speak(utterance)
  }
  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Sample transcripts', value: String(transcripts.length), change: 'Fictional conversation records', icon: Headphones, tone: 'sage' },
      { label: 'Browser speech preview', value: 'Available', change: 'If supported by this browser', icon: AudioLines, tone: 'brass' },
      { label: 'Voice provider', value: 'Not connected', change: 'ElevenLabs integration pending', icon: ShieldCheck, tone: 'neutral' },
    ]} />
    <div className="workspace-columns overview-columns">
      <Panel title="Voice interaction workspace" hint="Synthetic browser speech preview · not an original recording">
        <div className="voice-player"><button type="button" className="voice-play" aria-label={playing === transcripts[0][0] ? 'Stop transcript speech preview' : 'Speak transcript preview'} onClick={() => previewTranscript(transcripts[0][0])}>{playing === transcripts[0][0] ? <AudioLines size={20} /> : <Play size={18} />}</button><div className="voice-player-copy"><strong>{transcripts[0][0]}</strong><span>Sample transcript · browser speech preview · Nina Patel</span><div className="audio-wave" role="img" aria-label="Decorative sample waveform">{Array.from({ length: 48 }, (_, index) => <i key={index} style={{ height: `${18 + ((index * 17) % 44)}px` }} />)}</div><div className="audio-timing"><span>Transcript preview</span><span>System voice <Volume2 size={13} /></span></div></div></div>
        {playNotice && <p className="workspace-note" role="status">{playNotice}</p>}
        <div className="transcript-box"><div><strong>Transcript excerpt</strong><span>Fictional sample · speaker labels</span></div><p><b>Nina:</b> I’ll confirm the delivery window after the carrier posts the next scan.</p><p><b>Customer:</b> Please send the tracking update before our team closes on Friday.</p><Status tone="brass">Commitment detected · confirm delivery window</Status></div>
      </Panel>
      <Panel title="Voice preferences" hint="Local browser controls only">
        <div className="setting-row"><div><strong>Transcription preview</strong><small>Toggle the sample transcript display preference.</small></div><button type="button" role="switch" aria-label="Transcription preview" aria-checked={enabled} className={`switch ${enabled ? 'on' : ''}`} onClick={() => setEnabled(!enabled)}><i /></button></div>
        <div className="setting-row"><div><strong>Speaker labels</strong><small>Shown in the fictional transcript excerpt.</small></div><Status tone="sage">Sample</Status></div>
        <div className="setting-row"><div><strong>Audio retention</strong><small>No audio recording is stored by this frontend.</small></div><strong>None</strong></div>
        <div className="integration-state"><span className="online-dot" /> Browser speech preview · no voice provider connected</div>
      </Panel>
    </div>
    <Panel title="Transcription history" hint="Fictional sample conversations with extracted context">
      <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>CONVERSATION</th><th>DURATION</th><th>KEY SIGNAL</th><th>STATUS</th><th>PLAYBACK</th></tr></thead><tbody>{transcripts.map((row, index) => <tr key={row[0]}><td><strong>{row[0]}</strong><small>{index === 0 ? 'Today, 9:36 AM' : `Yesterday · sample ${index + 1}`}</small></td><td>{row[1]}</td><td>{enabled ? row[2] : 'Transcript display disabled'}</td><td><Status tone={row[3] === 'Needs review' ? 'copper' : 'sage'}>{row[3]}</Status></td><td><button className="workspace-icon-button" type="button" aria-label={`Play ${row[0]}`} onClick={() => previewTranscript(row[0])}><Play size={14} /></button></td></tr>)}</tbody></table></div>
    </Panel>
    <Panel title="Integration readiness" hint="Voice interface is prepared for a future server-side voice service">
      <div className="integration-state"><span className="status-dot neutral" /> ElevenLabs: not connected · no API key or voice ID is stored in this frontend.</div>
      <p className="workspace-note">The global assistant can use supported browser speech recognition and speech synthesis. Real-time audio streaming, provider authentication, and persistent recordings require an existing backend integration.</p>
    </Panel>
  </div>
}

export function AnalyticsWorkspace() {
  const [period, setPeriod] = useState<'7 days' | '30 days' | '90 days'>('30 days')
  const { customers, records, commitments } = useDemoData()
  const metrics = deriveWorkspaceMetrics(customers, records, commitments)
  const completedCommitments = commitments.filter((item) => getCommitmentTiming(item) === 'completed').length
  const eligibleCommitments = commitments.filter((item) => !['cancelled', 'awaiting-approval'].includes(getCommitmentTiming(item))).length
  const commitmentCompletionPercent = eligibleCommitments ? Math.round((completedCommitments / eligibleCommitments) * 100) : 0
  const onTrackCommitments = commitments.filter((item) => getCommitmentTiming(item) === 'on-track').length
  const unscheduledCommitments = commitments.filter((item) => getCommitmentTiming(item) === 'unscheduled').length
  const cancelledCommitments = commitments.filter((item) => getCommitmentTiming(item) === 'cancelled').length
  const customerRecordCounts = customers.map((customer) => ({
    name: customer.name,
    count: records.filter((record) => record.customer === customer.name).length,
  }))
  const maxCustomerRecords = Math.max(1, ...customerRecordCounts.map((item) => item.count))
  const days = Number.parseInt(period, 10) as 7 | 30 | 90
  const activity = useMemo(() => deriveRecordActivitySeries(records, days), [records, days])
  const ownerWorkload = useMemo(() => deriveOwnerWorkload(customers, records, commitments), [customers, records, commitments])
  const evidenceCoverage = useMemo(() => deriveEvidenceCoverage(records), [records])
  const chartWidth = 560
  const chartHeight = 154
  const chartInset = 8
  const xFor = (index: number) => chartInset + (index / Math.max(1, activity.buckets.length - 1)) * (chartWidth - chartInset * 2)
  const yFor = (value: number) => chartHeight - chartInset - (value / activity.maxValue) * (chartHeight - chartInset * 2)
  const activePoints = activity.buckets.map((bucket, index) => `${xFor(index)},${yFor(bucket.active)}`).join(' ')
  const resolvedPoints = activity.buckets.map((bucket, index) => `${xFor(index)},${yFor(bucket.resolved)}`).join(' ')
  const reportRows = [
    ['Customer profiles', String(customers.length), period],
    ['Open case records', String(metrics.openCases), period],
    ['Closed case records', String(metrics.closedCases), period],
    ['Active commitments', String(metrics.openCommitments), period],
    ['Awaiting promise approval', String(commitments.filter(isCommitmentApprovalPending).length), period],
    ['Overdue commitments', String(metrics.overdueCommitments), period],
    ['Level 4 independent confirmations', String(metrics.proofLevels[4]), period],
    ['Case records plotted in activity chart', String(activity.plottedRecords), period],
    ['Case records with unreadable dates', String(activity.undatedRecords), period],
    ['Records with source references', String(evidenceCoverage.withSources), period],
    ['Records without source references', String(evidenceCoverage.withoutSources), period],
    ['Source coverage percentage', `${evidenceCoverage.sourceCoveragePercent}%`, period],
    ...ownerWorkload.map((item) => [`Owner workload: ${item.owner}`, String(item.attentionScore), period]),
  ]
  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Open case records', value: String(metrics.openCases), change: 'Shared sample dataset', icon: MessageSquareText, tone: 'brass' },
      { label: 'Closed case records', value: String(metrics.closedCases), change: 'Shared sample dataset', icon: CheckCircle2, tone: 'sage' },
      { label: 'Level 4 outcomes', value: String(metrics.proofLevels[4]), change: 'Independently confirmed only', icon: ShieldCheck, tone: 'sage' },
    ]} />
    <Panel title="Support activity overview" hint="Grouped from the saved update dates on the shared case records">
      <div className="analytics-toolbar"><div className="segmented-filter">{(['7 days', '30 days', '90 days'] as const).map((item) => <button className={period === item ? 'selected' : ''} type="button" key={item} aria-pressed={period === item} onClick={() => setPeriod(item)}>{item}</button>)}</div><button className="workspace-secondary" type="button" onClick={() => downloadCsv('heilos-iq-analytics-demo.csv', ['Metric', 'Value', 'Selected display period'], reportRows)}><Download size={14} /> Export sample report</button></div>
      <div className="analytics-chart analytics-chart-data"><div className="chart-axis"><span>{activity.maxValue}</span><span>{Math.ceil(activity.maxValue * .66)}</span><span>{Math.ceil(activity.maxValue * .33)}</span><span>0</span></div><div className="chart-plot"><div className="chart-rules"><i /><i /><i /><i /></div><svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" role="img" aria-label={`Case record updates over the last ${period}: ${activity.buckets.reduce((sum, bucket) => sum + bucket.active, 0)} active and ${activity.buckets.reduce((sum, bucket) => sum + bucket.resolved, 0)} resolved records`}>
        <polyline points={activePoints} fill="none" stroke="var(--orange)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={resolvedPoints} fill="none" stroke="var(--sage)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {activity.buckets.map((bucket, index) => <g key={`${bucket.label}-${index}`}><circle cx={xFor(index)} cy={yFor(bucket.active)} r="4" fill="var(--card)" stroke="var(--orange)" strokeWidth="2"><title>{`${bucket.label}: ${bucket.active} active records`}</title></circle><circle cx={xFor(index)} cy={yFor(bucket.resolved)} r="4" fill="var(--card)" stroke="var(--sage)" strokeWidth="2"><title>{`${bucket.label}: ${bucket.resolved} resolved records`}</title></circle></g>)}
      </svg><div className="chart-months">{activity.buckets.map((bucket, index) => <span key={`${bucket.label}-${index}`}>{bucket.label}</span>)}</div></div></div>
      <div className="analytics-legend"><span><i className="orange" />Active records</span><span><i className="sage" />Resolved records</span><span>{activity.plottedRecords} records plotted · {period}</span></div>
      <p className="workspace-note">This chart groups the current sample records by their saved update date and current status. It is not a historical event stream. {activity.undatedRecords ? `${activity.undatedRecords} records have dates that could not be interpreted and are excluded.` : 'All records have a usable update date.'}</p>
    </Panel>
    <div className="workspace-columns">
      <Panel title="Customer record activity" hint="Number of linked sample cases for each customer">
        <div className="horizontal-bars">{customerRecordCounts.map((item) => <div className="horizontal-bar-row" key={item.name}><span>{item.name}</span><div><i style={{ width: `${item.count / maxCustomerRecords * 100}%` }} /></div><small>{item.count} cases</small></div>)}</div>
      </Panel>
      <Panel title="Commitment status" hint="Calculated from the shared commitment ledger">
        <div className="analytics-kpi"><strong>{completedCommitments}</strong><span>completed of {eligibleCommitments} commitments excluding cancelled items</span></div>
        <div className="analytics-completion-meter" role="img" aria-label={`${commitmentCompletionPercent}% of non-cancelled commitments are completed`}><i style={{ width: `${commitmentCompletionPercent}%` }} /></div>
        <div className="analytics-completion-label"><span>Completion share</span><strong>{commitmentCompletionPercent}%</strong></div>
        <div className="mini-report-rows"><div><span>Active commitments</span><strong>{metrics.openCommitments}</strong></div><div><span>Overdue</span><strong>{metrics.overdueCommitments}</strong></div><div><span>Due within 24 hours</span><strong>{metrics.dueSoonCommitments}</strong></div><div><span>On track</span><strong>{onTrackCommitments}</strong></div><div><span>No deadline</span><strong>{unscheduledCommitments}</strong></div><div><span>Cancelled</span><strong>{cancelledCommitments}</strong></div></div>
      </Panel>
    </div>
    <div className="workspace-columns">
      <Panel title="Resolution proof distribution" hint="Proof level is calculated from each sample record">
        <ProofDistributionChart records={records} />
        <p className="workspace-note">A claimed or evidence-supplied outcome is not treated as independent confirmation. Select a segment to inspect the records included in that proof band.</p>
      </Panel>
      <Panel title="Contradiction monitoring" hint="Current case status flags, not inferred model confidence">
        <div className="mini-report-rows"><div><span>Open conflicts</span><strong>{records.filter(isActiveConflictRecord).length}</strong></div><div><span>Under review</span><strong>{records.filter((record) => isActiveConflictRecord(record) && /under review/i.test(record.status)).length}</strong></div><div><span>Evidence / review flags</span><strong>{metrics.needsReview}</strong></div><div><span>Sample records in scope</span><strong>{records.length}</strong></div></div>
      </Panel>
    </div>
    <div className="workspace-columns">
      <Panel title="Owner workload distribution" hint="Open cases and active commitments grouped by accountable owner">
        {ownerWorkload.length ? <div className="owner-workload-list">{ownerWorkload.slice(0, 6).map((item) => <div className="owner-workload-row" key={item.owner}>
          <div className="owner-workload-identity"><span className="owner-workload-avatar">{item.owner.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{item.owner}</strong><small>{item.activeCases} open cases · {item.activeCommitments} active commitments</small></span></div>
          <div className="owner-workload-meter" role="img" aria-label={`${item.owner}: ${item.attentionScore} attention points`}><i style={{ width: `${Math.max(4, Math.min(100, item.attentionScore / Math.max(1, ownerWorkload[0]?.attentionScore ?? 1) * 100))}%` }} /></div>
          <div className="owner-workload-stat"><strong>{item.attentionScore}</strong><small>load points</small></div>
          <div className="owner-workload-flags">{item.overdueCommitments > 0 && <span className="copper">{item.overdueCommitments} overdue</span>}{item.reviewCases > 0 && <span>{item.reviewCases} review</span>}</div>
        </div>)}</div> : <p className="workspace-note">Owner workload appears when cases or commitments are assigned.</p>}
        <p className="workspace-note">Load points combine open work, evidence reviews and overdue items. They are a workload cue, not an employee performance score.</p>
      </Panel>
      <Panel title="Evidence source coverage" hint="Source references across the shared case dataset">
        <div className="evidence-coverage-summary"><div><strong>{evidenceCoverage.sourceCoveragePercent}%</strong><span>records with source references</span></div><div className="evidence-coverage-meter" role="img" aria-label={`${evidenceCoverage.sourceCoveragePercent}% of records have source references`}><i style={{ width: `${evidenceCoverage.sourceCoveragePercent}%` }} /></div></div>
        <div className="evidence-coverage-rows"><div><span><i className="sage" />Records with source references</span><strong>{evidenceCoverage.withSources}</strong></div><div><span><i className="neutral" />Records without source references</span><strong>{evidenceCoverage.withoutSources}</strong></div><div><span><i className="brass" />Independently confirmed outcomes</span><strong>{evidenceCoverage.independentlyConfirmed}</strong></div></div>
        <p className="workspace-note">A source reference supports traceability; it does not prove independent verification.</p>
      </Panel>
    </div>
    <Panel title="Current workspace summary" hint="A data-derived snapshot, not a trend comparison">
      <div className="comparison-table"><span>Measure</span><span>Current sample</span><span>Source</span><span>Type</span><strong>Customers</strong><strong>{customers.length}</strong><strong>Customer directory</strong><Status tone="sage">Count</Status><strong>Open cases</strong><strong>{metrics.openCases}</strong><strong>Case records</strong><Status tone="brass">Count</Status><strong>Active commitments</strong><strong>{metrics.openCommitments}</strong><strong>Promise ledger</strong><Status tone="brass">Count</Status><strong>Independent outcomes</strong><strong>{metrics.proofLevels[4]}</strong><strong>Proof level 4</strong><Status tone="sage">Verified</Status></div>
    </Panel>
  </div>
}

export function AuditWorkspace() {
  const { auditEvents } = useDemoData()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All events')
  const filtered = auditEvents.filter((event) => {
    const matchesFilter = filter === 'All events' || event.entityType === filter
    const haystack = `${event.actor} ${event.action} ${event.entityType} ${event.entityId} ${event.summary}`
    return matchesFilter && haystack.toLowerCase().includes(search.toLowerCase())
  })
  const attentionCount = auditEvents.filter((event) => event.severity === 'attention').length
  const successCount = auditEvents.filter((event) => event.severity === 'success').length
  const latestAt = auditEvents[0]?.at
  const rows = filtered.map((event) => [
    formatAuditTimestamp(event.at),
    event.actor,
    event.action,
    `${event.entityType}: ${event.entityId}`,
    event.summary,
    event.severity,
  ])

  return <div className="workspace-stack">
    <MetricStrip items={[
      { label: 'Local activity entries', value: String(auditEvents.length), change: 'Browser-local change history', icon: Activity, tone: 'sage' },
      { label: 'Attention events', value: String(attentionCount), change: 'Changes marked for review', icon: AlertTriangle, tone: 'copper' },
      { label: 'Successful actions', value: String(successCount), change: 'Created or completed items', icon: CheckCircle2, tone: 'brass' },
    ]} />
    <div className="workspace-columns overview-columns">
      <Panel title="Workspace activity" hint="The latest changes made through this browser preview">
        <div className="audit-overview-head">
          <div><span className="eyebrow-small">MOST RECENT LOCAL EVENT</span><strong>{latestAt ? formatAuditTimestamp(latestAt) : 'No activity recorded'}</strong><small>{auditEvents[0]?.action ?? 'Your changes will appear here.'}</small></div>
          <span className="audit-local-badge"><i /> Local event stream</span>
        </div>
        <Timeline entries={auditEvents.slice(0, 5).map((event) => ({
          time: formatAuditTimestamp(event.at),
          title: `${event.actor} · ${event.action}`,
          detail: `${event.entityType}: ${event.entityId} · ${event.summary}`,
          tone: event.severity === 'attention' ? 'copper' : event.severity === 'success' ? 'sage' : 'brass',
        }))} />
      </Panel>
      <Panel title="Security posture" hint="Capabilities that must be enforced by a trusted backend">
        <div className="security-score"><div><strong>Preview only</strong><span>This browser ledger is editable and is not an immutable security record.</span></div><Status tone="brass">Not production-secured</Status></div>
        <div className="security-control"><ShieldCheck size={15} /><span>Server-side role enforcement</span><Status tone="neutral">Not connected</Status></div>
        <div className="security-control"><FileCheck2 size={15} /><span>Signed, append-only audit storage</span><Status tone="neutral">Not connected</Status></div>
        <div className="security-control"><UsersRound size={15} /><span>Tenant isolation and access reviews</span><Status tone="neutral">Not configured</Status></div>
        <p className="workspace-note">The local activity stream is useful for previewing workflows. It must not be used as proof of access, compliance or data integrity.</p>
      </Panel>
    </div>
    <Panel title="Activity ledger" hint="Customer, case, commitment and workspace actions recorded by this frontend">
      <div className="analytics-toolbar">
        <ModuleToolbar search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} filters={['All events', 'Customer', 'Case', 'Commitment', 'Workspace']} />
        <button type="button" className="workspace-secondary" onClick={() => downloadCsv('heilos-iq-local-activity.csv', ['Timestamp', 'Actor', 'Action', 'Entity', 'Summary', 'Severity'], rows)}><Download size={14} /> Export activity</button>
      </div>
      <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>TIME</th><th>ACTOR</th><th>ACTION</th><th>ENTITY</th><th>SUMMARY</th><th>PRIORITY</th></tr></thead><tbody>
        {filtered.map((event) => <tr key={event.id}>
          <td><time dateTime={event.at}>{formatAuditTimestamp(event.at)}</time></td>
          <td><strong>{event.actor}</strong><small>{event.id}</small></td>
          <td>{event.action}</td>
          <td><strong>{event.entityType}</strong><small>{event.entityId}</small></td>
          <td className="audit-summary-cell">{event.summary}</td>
          <td><Status tone={event.severity === 'attention' ? 'copper' : event.severity === 'success' ? 'sage' : 'neutral'}>{event.severity}</Status></td>
        </tr>)}
        {filtered.length === 0 && <tr><td colSpan={6} className="workspace-empty">No local events match this search or filter.</td></tr>}
      </tbody></table></div>
    </Panel>
    <p className="workspace-note">All entries in this module are browser-local demonstration data. A production audit trail must be generated server-side, protected from client modification, access-controlled and retained according to the organization's policy.</p>
  </div>
}
