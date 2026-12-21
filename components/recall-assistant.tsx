'use client'

import { createLocalId } from '@/lib/identifiers'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowUp,
  FileText,
  FilePlus2,
  LoaderCircle,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { getDemoAssistantReply } from '@/lib/demo-assistant'
import { MAX_CHAT_ATTACHMENT_SIZE, parseAssistantHistory, serializeAssistantHistory, type StoredChatEvidence, type StoredChatMessage } from '@/lib/chat-history'
import { useDemoData } from '@/components/demo-data-provider'

type ChatMessage = StoredChatMessage
type VoiceRecognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}
type VoiceRecognitionConstructor = new () => VoiceRecognition

const suggestions = ['What needs attention today?', 'Find overdue promises', 'Review resolution evidence']
const initialMessage: ChatMessage = {
  role: 'assistant',
  content: 'Welcome to HEILOS IQ. Select a customer and support case to ask about verified records and customer history, or explore the fictional preview in local demo mode.',
  time: 'Now',
}
const allowedFileTypes = new Set(['application/pdf', 'text/csv', 'text/plain', 'image/png', 'image/jpeg', 'image/webp'])
const maximumFileSize = MAX_CHAT_ATTACHMENT_SIZE
const CHAT_STORAGE_KEY = 'heilos-iq-assistant-history-v1'
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'https://heilos-iq-3cdq.onrender.com').replace(/\/+$/, '')

type AssistantMode = 'checking' | 'live' | 'demo' | 'unavailable'
type CloudOrganization = { id: string; name: string; role: string }
type CloudCustomer = { id: string; display_name: string; email: string | null }
type CloudCase = { ticketId: string; conversationId: string; ticketRef: string; customerId: string; subject: string; status: string; priority: string }
type ApiData = Record<string, unknown>

async function assistantApiRequest(path: string, init: RequestInit = {}): Promise<ApiData> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
  })
  let payload: unknown
  try { payload = await response.json() } catch { throw new Error(`The cloud service returned an invalid response (HTTP ${response.status}).`) }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('The cloud service returned an invalid response.')
  const data = payload as ApiData
  if (!response.ok || data.ok !== true) {
    const message = typeof data.message === 'string' ? data.message : `The cloud request failed (HTTP ${response.status}).`
    throw new Error(message)
  }
  return data
}

function parseEvidence(value: unknown): StoredChatEvidence[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 20).flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const evidence = item as Record<string, unknown>
    return typeof evidence.id === 'string' && evidence.id.length <= 80
      && typeof evidence.label === 'string' && evidence.label.length <= 240
      ? [{ id: evidence.id, label: evidence.label }] : []
  })
}

function clockTime() {
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date())
}

function formatFileSize(size: number) {
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`
}


export function RecallAssistant({ activePage = 'Command centre' }: { activePage?: string }) {
  const { customers, records, commitments, addRecord } = useDemoData()
  const [open, setOpen] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [complaintCustomer, setComplaintCustomer] = useState(customers[0]?.name ?? '')
  const [draft, setDraft] = useState('')
  const [transcript, setTranscript] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([initialMessage])
  const [assistantMode, setAssistantMode] = useState<AssistantMode>('demo')
  const [cloudOrganizations, setCloudOrganizations] = useState<CloudOrganization[]>([])
  const [cloudCustomers, setCloudCustomers] = useState<CloudCustomer[]>([])
  const [cloudCases, setCloudCases] = useState<CloudCase[]>([])
  const [selectedOrganizationId, setSelectedOrganizationId] = useState('')
  const [selectedCloudCustomerId, setSelectedCloudCustomerId] = useState('')
  const [selectedCloudCaseId, setSelectedCloudCaseId] = useState('')
  const [historyReady, setHistoryReady] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [attachment, setAttachment] = useState<File | null>(null)
  const [attachmentPreview, setAttachmentPreview] = useState('')
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selectedVoiceName, setSelectedVoiceName] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const wasOpenRef = useRef(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const recognitionRef = useRef<VoiceRecognition | null>(null)
  const transcriptRef = useRef('')
  const pendingIdempotencyRef = useRef<{ scope: string; key: string } | null>(null)

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(CHAT_STORAGE_KEY)
      const valid = parseAssistantHistory(stored)
      if (valid.length) setMessages(valid)
    } catch {
      // A damaged or unavailable local history must not block the assistant.
    } finally {
      setHistoryReady(true)
    }
  }, [])

  useEffect(() => {
    if (!historyReady) return
    try {
      window.localStorage.setItem(CHAT_STORAGE_KEY, serializeAssistantHistory(messages))
    } catch {
      // The active chat remains available in memory if storage is unavailable.
    }
  }, [messages, historyReady])

  useEffect(() => {
    if (!open || assistantMode !== 'checking') return
    let active = true
    void (async () => {
      try {
        const session = await assistantApiRequest('/api/auth/session')
        if (!active) return
        if (session.authenticated !== true) {
          setAssistantMode('demo')
          setCloudOrganizations([]); setCloudCustomers([]); setCloudCases([])
          setSelectedOrganizationId(''); setSelectedCloudCustomerId(''); setSelectedCloudCaseId('')
          return
        }
        const result = await assistantApiRequest('/api/organizations')
        if (!active) return
        const list = Array.isArray(result.organizations) ? result.organizations as CloudOrganization[] : []
        setCloudOrganizations(list)
        setSelectedOrganizationId(list[0]?.id ?? '')
        setSelectedCloudCustomerId(''); setSelectedCloudCaseId('')
        setAssistantMode('live')
        if (!list.length) setError('You are signed in, but this account has no organisation yet. Create one in Settings → Integrations before using the live assistant.')
        else setError('')
      } catch {
        if (!active) return
        // The public preview remains usable when the optional tenant-auth backend
        // is not configured. Demo requests still run through server-side Gemini
        // and the fixed synthetic Hindsight bank.
        setAssistantMode('demo')
        setError('Cloud customer records are not connected yet. Using the Gemini + Hindsight synthetic preview.')
      }
    })()
    return () => { active = false }
  }, [open, assistantMode])

  useEffect(() => {
    if (assistantMode !== 'live' || !selectedOrganizationId) {
      if (assistantMode === 'live' && !selectedOrganizationId) {
        setCloudCustomers([]); setCloudCases([]); setSelectedCloudCustomerId(''); setSelectedCloudCaseId('')
      }
      return
    }
    let active = true
    setCloudCustomers([]); setCloudCases([]); setSelectedCloudCustomerId(''); setSelectedCloudCaseId('')
    void assistantApiRequest(`/api/customers?${new URLSearchParams({ organizationId: selectedOrganizationId }).toString()}`)
      .then((result) => {
        if (!active) return
        const list = Array.isArray(result.customers) ? result.customers as CloudCustomer[] : []
        setCloudCustomers(list)
        setSelectedCloudCustomerId(list[0]?.id ?? '')
        if (!list.length) setError('This organisation has no customer records yet. Add a customer in Settings → Integrations.')
        else setError('')
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Customer records could not be loaded.') })
    return () => { active = false }
  }, [assistantMode, selectedOrganizationId])

  useEffect(() => {
    if (assistantMode !== 'live' || !selectedOrganizationId || !selectedCloudCustomerId) {
      if (assistantMode === 'live') { setCloudCases([]); setSelectedCloudCaseId('') }
      return
    }
    let active = true
    setCloudCases([]); setSelectedCloudCaseId('')
    const query = new URLSearchParams({ organizationId: selectedOrganizationId, customerId: selectedCloudCustomerId })
    void assistantApiRequest(`/api/cases?${query.toString()}`)
      .then((result) => {
        if (!active) return
        const list = Array.isArray(result.cases) ? result.cases as CloudCase[] : []
        setCloudCases(list)
        setSelectedCloudCaseId(list[0]?.ticketId ?? '')
        if (!list.length) setError('No support cases were found for this customer. Create a case in Settings → Integrations.')
        else setError('')
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Support cases could not be loaded.') })
    return () => { active = false }
  }, [assistantMode, selectedOrganizationId, selectedCloudCustomerId])

  useEffect(() => {
    if (customers.some((customer) => customer.name === complaintCustomer)) return
    if (customers[0]) setComplaintCustomer(customers[0].name)
  }, [customers, complaintCustomer])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending])

  useEffect(() => {
    if (!open) return
    if (voiceOpen) {
      panelRef.current?.querySelector<HTMLElement>('.voice-controls button:not([disabled])')?.focus()
      return
    }
    inputRef.current?.focus()
  }, [open, voiceOpen])

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true
      return
    }
    if (wasOpenRef.current) {
      fabRef.current?.focus()
      wasOpenRef.current = false
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') closeAssistant()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [open])

  function handlePanelKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Tab') return
    const candidates = panelRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    )
    if (!candidates?.length) return
    const first = candidates[0]
    const last = candidates[candidates.length - 1]
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  useEffect(() => {
    if (!attachment || !attachment.type.startsWith('image/')) {
      setAttachmentPreview('')
      return
    }
    const url = URL.createObjectURL(attachment)
    setAttachmentPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [attachment])

  useEffect(() => {
    if (!("speechSynthesis" in window)) return
    const refreshVoices = () => setAvailableVoices(window.speechSynthesis.getVoices())
    refreshVoices()
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices)
  }, [])

  useEffect(() => () => {
    recognitionRef.current?.stop()
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
  }, [])

  function speak(text: string) {
    if (!('speechSynthesis' in window)) {
      setError('Spoken responses are not supported in this browser. You can continue in text mode.')
      return
    }
    window.speechSynthesis.cancel()
    setMuted(false)
    const utterance = new SpeechSynthesisUtterance(text)
    const selectedVoice = availableVoices.find((voice) => voice.name === selectedVoiceName)
    if (selectedVoice) utterance.voice = selectedVoice
    utterance.onstart = () => setSpeaking(true)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => {
      setSpeaking(false)
      setError('The browser could not play the spoken response. The text reply is still available.')
    }
    window.speechSynthesis.speak(utterance)
  }

  function openAssistant() {
    setAssistantMode('checking')
    setCloudOrganizations([]); setCloudCustomers([]); setCloudCases([])
    setSelectedOrganizationId(''); setSelectedCloudCustomerId(''); setSelectedCloudCaseId('')
    setError('')
    setOpen(true)
  }

  async function sendMessage(value = draft, selectedFile = attachment, speakResponse = false) {
    const content = value.trim()
    if ((!content && !selectedFile) || sending) return
    if (assistantMode === 'checking' || assistantMode === 'unavailable') {
      setError('The assistant connection is not ready. Reopen the assistant to check the cloud session, or choose the local preview.')
      return
    }
    const selectedCase = cloudCases.find((item) => item.ticketId === selectedCloudCaseId)
    if (assistantMode === 'live' && (!selectedOrganizationId || !selectedCloudCustomerId || !selectedCase)) {
      setError('Select an organisation, customer and support case before sending a live assistant message.')
      return
    }
    if (assistantMode === 'live' && selectedFile) {
      setError('Live attachment upload and analysis are not implemented. Remove the attachment and send only the message text.')
      return
    }
    setError('')
    setDraft('')
    setAttachment(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    const attachmentSummary = selectedFile
      ? { name: selectedFile.name, size: selectedFile.size, type: selectedFile.type || 'unknown' }
      : undefined
    const userMessage: ChatMessage = {
      role: 'user',
      content: content || 'Please note the attached file.',
      time: clockTime(),
      ...(attachmentSummary ? { attachment: attachmentSummary } : {}),
    }
    const nextMessages = [...messages, userMessage].slice(-80)
    setMessages(nextMessages)
    setSending(true)
    try {
      let responseText: string
      let evidence: StoredChatEvidence[] = []
      let persistenceStatus: ChatMessage['status']
      if (assistantMode === 'live' && selectedCase) {
        const idempotencyScope = [selectedOrganizationId, selectedCloudCustomerId, selectedCase.ticketId, selectedCase.conversationId, content].join(':')
        const idempotencyKey = pendingIdempotencyRef.current?.scope === idempotencyScope
          ? pendingIdempotencyRef.current.key
          : (globalThis.crypto?.randomUUID?.() ?? createLocalId('assistant'))
        pendingIdempotencyRef.current = { scope: idempotencyScope, key: idempotencyKey }
        const result = await assistantApiRequest('/api/assistant/chat', {
          method: 'POST',
          body: JSON.stringify({
            organizationId: selectedOrganizationId,
            customerId: selectedCloudCustomerId,
            ticketId: selectedCase.ticketId,
            conversationId: selectedCase.conversationId,
            message: content,
            idempotencyKey,
          }),
        })
        pendingIdempotencyRef.current = null
        if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('The live assistant returned no answer.')
        responseText = result.answer
        evidence = parseEvidence(result.evidence)
        if (result.memoryStatus === 'queued' && typeof result.interactionId === 'string') persistenceStatus = 'persisted-memory-queued'
      } else if (attachmentSummary) {
        const reply = await getDemoAssistantReply(content || 'attached file', nextMessages, { customers, records, commitments })
        responseText = `${reply} The selected file “${attachmentSummary.name}” is displayed as a local preview only. This preview does not upload or read its contents.`
      } else {
        const result = await assistantApiRequest('/api/demo/assistant', {
          method: 'POST',
          body: JSON.stringify({ question: content }),
        })
        if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('Gemini returned no answer.')
        responseText = result.answer
        evidence = parseEvidence(result.evidence)
        if (result.memoryStatus === 'unavailable') {
          responseText += '\n\nHindsight memory is currently unavailable; this answer used only the fixed fictional case record.'
        }
      }
      const assistantMessage: ChatMessage = { role: 'assistant', content: responseText, time: clockTime(), ...(evidence.length ? { evidence } : {}), ...(persistenceStatus ? { status: persistenceStatus } : {}) }
      setMessages((current) => [...current, assistantMessage].slice(-80))
      if (speakResponse) speak(responseText)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (assistantMode === 'live'
        ? 'The live assistant could not complete the request. No demo response was substituted.'
        : 'The local demonstration assistant could not prepare a response. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  function logComplaint() {
    if (assistantMode !== 'demo') return
    const content = draft.trim()
    if (!content) {
      setError('Describe the complaint before creating a demo case.')
      return
    }
    const caseId = createLocalId('HI')
    const selectedCustomer = customers.find((customer) => customer.name === complaintCustomer) ?? customers[0]
    if (!selectedCustomer) {
      setError('Create a customer profile before logging a complaint in this local demonstration.')
      return
    }
    const created = addRecord({
      id: caseId,
      title: `Complaint: ${content.slice(0, 64)}${content.length > 64 ? '…' : ''}`,
      customer: selectedCustomer.name,
      detail: 'Submitted through the HEILOS IQ assistant · local demonstration only',
      owner: 'Unassigned',
      status: 'Needs triage',
      tone: 'copper',
      date: 'Just now',
      proofLevel: 0,
      sources: [],
    })
    if (!created) {
      setError('The complaint was not saved. Verify that the selected customer still exists and try again.')
      return
    }
    const complaintExchange: ChatMessage[] = [
      { role: 'user', content, time: clockTime() },
      { role: 'assistant', content: `A local demonstration case ${caseId} has been added for ${selectedCustomer.name} to the shared case records. No real support ticket was sent and no customer was contacted.`, time: clockTime() },
    ]
    setMessages((current) => [...current, ...complaintExchange].slice(-80))
    setDraft('')
    setError('')
  }

  function selectAttachment(file?: File) {
    if (!file) return
    if (assistantMode === 'live') {
      setAttachment(null)
      setError('Live attachment upload and analysis are not implemented. You can still use text chat.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setError('')
    if (!allowedFileTypes.has(file.type)) {
      setAttachment(null)
      setError('Choose a PDF, CSV, TXT, PNG, JPG or WEBP file.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    if (file.size > maximumFileSize) {
      setAttachment(null)
      setError('The selected file is larger than the 10 MB demonstration limit.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setAttachment(file)
  }

  function toggleListening() {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const browserWindow = window as Window & { SpeechRecognition?: VoiceRecognitionConstructor; webkitSpeechRecognition?: VoiceRecognitionConstructor }
    const Recognition = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition
    if (!Recognition) {
      setError('Voice input is not available in this browser. You can still use text mode.')
      return
    }
    const recognition = new Recognition()
    recognition.lang = 'en-IN'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.onresult = (event) => {
      const text = Array.from({ length: event.results.length }, (_, index) => event.results[index]?.[0]?.transcript ?? '').filter(Boolean).join(' ').trim()
      transcriptRef.current = text
      setTranscript(text)
    }
    recognition.onend = () => {
      setListening(false)
      const spokenQuestion = transcriptRef.current.trim()
      transcriptRef.current = ''
      if (spokenQuestion) {
        setTranscript('')
        void sendMessage(spokenQuestion, null, true)
      }
    }
    recognition.onerror = () => {
      setListening(false)
      setError('Microphone access ended. Check the browser permission and try again.')
    }
    recognitionRef.current = recognition
    transcriptRef.current = ''
    setTranscript('')
    setError('')
    setListening(true)
    try {
      recognition.start()
    } catch {
      setListening(false)
      setError('The browser could not start voice input. Check microphone permissions and try again.')
    }
  }

  function toggleMute() {
    if (!('speechSynthesis' in window)) return
    if (muted) window.speechSynthesis.resume()
    else window.speechSynthesis.pause()
    setMuted((value) => !value)
  }

  function closeAssistant() {
    recognitionRef.current?.stop()
    window.speechSynthesis?.cancel()
    setListening(false)
    setSpeaking(false)
    setMuted(false)
    setVoiceOpen(false)
    setOpen(false)
  }

  function submitFromKeyboard(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      void sendMessage()
    }
  }

  return (
    <>
      {!open && <button ref={fabRef} className="assistant-fab" type="button" aria-label="Open HEILOS IQ assistant" onClick={openAssistant}><Sparkles size={19} /></button>}
      {open && <>
        <button type="button" className="assistant-dismiss-layer" aria-label="Close assistant" onClick={closeAssistant} />
        <section ref={panelRef} onKeyDown={handlePanelKeyDown} className={`assistant-panel ${voiceOpen ? 'assistant-voice-panel' : ''}`} role="dialog" aria-modal="true" aria-label="HEILOS IQ assistant" aria-describedby="assistant-dialog-description">
          <p id="assistant-dialog-description" className="sr-only">HEILOS IQ assistant with a secure live cloud mode for authenticated support cases and a separate local fictional-data preview.</p>
          <header className="assistant-header">
            <div className="assistant-heading-icon"><Sparkles size={16} /></div>
            <div className="assistant-heading-copy"><strong>HEILOS IQ assistant</strong><span><i /> {assistantMode === 'live' ? 'Live cloud · Gemini + Hindsight' : assistantMode === 'checking' ? 'Checking secure session…' : assistantMode === 'unavailable' ? 'Cloud connection unavailable' : 'Local demo mode'}</span></div>
            <button type="button" className="assistant-header-action" aria-label="New conversation" title="New conversation" onClick={() => { setMessages([initialMessage]); setError(''); setVoiceOpen(false); setMuted(false); setAttachment(null) }}><Plus size={16} /></button>
            <button type="button" className="assistant-header-action" aria-label="Close assistant" title="Close assistant" onClick={closeAssistant}><X size={16} /></button>
          </header>

          {voiceOpen ? <div className="voice-stage">
            <div className={`voice-orbit ${listening || speaking ? 'is-listening' : ''}`}><div className="voice-orbit-core"><Sparkles size={26} /></div><i /><i /><i /></div>
            <span className="voice-overline">VOICE MODE · BROWSER SPEECH</span>
            <h2>{listening ? 'I’m listening' : sending ? 'Preparing a reply' : speaking ? 'Speaking' : 'Talk it through'}</h2>
            <p>{listening ? 'Speak naturally. Your words will appear here.' : speaking ? 'Your browser is reading the assistant response.' : 'Ask a question out loud and hear the assistant response.'}</p>
            <div className="transcript-preview" aria-live="polite" aria-atomic="true">{transcript || (listening ? 'Waiting for your voice…' : 'Your transcript will appear here')}</div>
            <div className={`voice-waveform ${listening || speaking ? 'active' : ''}`} aria-hidden="true">{Array.from({ length: 25 }, (_, index) => <i key={index} style={{ height: `${8 + ((index * 13) % 25)}px` }} />)}</div>
            {availableVoices.length > 0 && <label className="voice-selection">Voice <select value={selectedVoiceName} onChange={(event) => setSelectedVoiceName(event.target.value)}><option value="">System default</option>{availableVoices.map((voice) => <option key={`${voice.name}-${voice.lang}`} value={voice.name}>{voice.name} · {voice.lang}</option>)}</select></label>}
            <div className="voice-controls">
              <button className={`voice-control ${listening ? 'muted-control' : ''}`} type="button" aria-label={listening ? 'Stop listening' : 'Start listening'} onClick={toggleListening}>{listening ? <MicOff size={17} /> : <Mic size={17} />}</button>
              {transcript && !listening && <button className="voice-send" type="button" disabled={sending} onClick={() => { void sendMessage(transcript, null, true); setTranscript('') }}>Send question <ArrowUp size={15} /></button>}
              <button className="voice-control" type="button" aria-label={muted ? 'Unmute spoken response' : 'Mute spoken response'} title={muted ? 'Unmute' : 'Mute'} disabled={!speaking} onClick={toggleMute}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
              <button className="voice-control end-call" type="button" aria-label="Return to text chat" onClick={() => { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); setListening(false); setSpeaking(false); setMuted(false); setVoiceOpen(false) }}><X size={17} /></button>
            </div>
            <div className="voice-privacy"><Volume2 size={13} /> Uses browser speech features · no external voice service</div>
          </div> : <>
            <div className="assistant-context"><FileText size={13} /><span>Context: {activePage}</span><span className="context-separator">·</span><span>{assistantMode === 'live' ? 'Authenticated cloud records' : 'Fictional demo records'}</span></div>
            {assistantMode === 'live' && <div className="assistant-live-scope">
              <label><span>Organisation</span><select value={selectedOrganizationId} onChange={(event) => { setSelectedOrganizationId(event.target.value); setSelectedCloudCustomerId(''); setSelectedCloudCaseId('') }} aria-label="Select organisation"><option value="">Select organisation</option>{cloudOrganizations.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}</select></label>
              <label><span>Customer</span><select value={selectedCloudCustomerId} onChange={(event) => { setSelectedCloudCustomerId(event.target.value); setSelectedCloudCaseId('') }} disabled={!cloudCustomers.length} aria-label="Select customer"><option value="">Select customer</option>{cloudCustomers.map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}</select></label>
              <label><span>Support case</span><select value={selectedCloudCaseId} onChange={(event) => setSelectedCloudCaseId(event.target.value)} disabled={!cloudCases.length} aria-label="Select support case"><option value="">Select case</option>{cloudCases.map((item) => <option key={item.ticketId} value={item.ticketId}>{item.ticketRef} · {item.subject}</option>)}</select></label>
            </div>}
            {assistantMode === 'checking' && <div className="assistant-mode-notice"><LoaderCircle size={13} className="spin" /> Checking your Neon Auth session and organisation access…</div>}
            {assistantMode === 'unavailable' && <div className="assistant-mode-notice">Cloud access could not be verified. <button type="button" onClick={() => { setAssistantMode('demo'); setError('') }}>Use local demo preview</button></div>}
            <div className="assistant-messages" aria-live="polite">
              <div className="welcome-stamp">{assistantMode === 'live' ? 'LIVE CLOUD' : 'LOCAL DEMO'} <i /></div>
              {messages.map((message, index) => <div key={`${message.time}-${index}`} className={`message-row ${message.role === 'user' ? 'user-message-row' : ''}`}>
                {message.role === 'assistant' && <div className="message-avatar"><Sparkles size={13} /></div>}
                <div className={`message-content ${message.role === 'user' ? 'user-message' : ''}`}>
                  {message.role === 'assistant' && index === 0 && <span className="message-author">HEILOS IQ</span>}
                  <p>{message.content}</p>
                  {message.attachment && <div className="message-attachment"><FileText size={12} /><span>{message.attachment.name}</span><small>{formatFileSize(message.attachment.size)}</small></div>}
                  {message.evidence && message.evidence.length > 0 && <div className="assistant-evidence"><strong>Verified sources</strong>{message.evidence.map((item) => <span key={item.id}>{item.label}</span>)}</div>}
                  {message.status === 'persisted-memory-queued' && <div className="assistant-persisted-status">Saved to case history · Hindsight retention queued</div>}
                  <time>{message.time}</time>
                </div>
              </div>)}
              {sending && <div className="message-row"><div className="message-avatar"><Sparkles size={13} /></div><div className="thinking-indicator"><LoaderCircle size={14} className="spin" /><span>{assistantMode === 'live' ? 'Checking case evidence and preparing a response…' : 'Preparing a local response…'}</span></div></div>}
              {error && <div className="assistant-error" role="alert">{error}</div>}
              {messages.length === 1 && <div className="suggestion-list">{suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => void sendMessage(suggestion)}>{suggestion}<ArrowUp size={13} /></button>)}</div>}
              <div ref={endRef} />
            </div>
            <div className="assistant-composer-wrap">
              {assistantMode === 'demo' && <label className="assistant-complaint-target">Log a complaint for <select disabled={customers.length === 0} value={complaintCustomer} onChange={(event) => setComplaintCustomer(event.target.value)} aria-label="Customer for complaint case">{customers.map((customer) => <option key={customer.name} value={customer.name}>{customer.name}</option>)}</select></label>}
              {attachment && <div className="attached-file"><FileText size={13} /><span>{attachment.name} · {formatFileSize(attachment.size)}</span>{attachmentPreview && <img src={attachmentPreview} alt={`Preview of ${attachment.name}`} /> }<button type="button" aria-label="Remove attachment" onClick={() => { setAttachment(null); if (fileInputRef.current) fileInputRef.current.value = '' }}><X size={12} /></button></div>}
              <div className="assistant-composer">
                <textarea ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={submitFromKeyboard} maxLength={4_000} placeholder="Ask about a case, promise, or customer..." rows={2} aria-label="Message HEILOS IQ assistant" />
                <div className="composer-toolbar">
                  <label className="composer-tool" title={assistantMode === 'live' ? 'Live attachment analysis is not enabled' : 'Attach a local preview file'}><input ref={fileInputRef} type="file" disabled={assistantMode === 'live' || assistantMode === 'checking'} className="sr-only" accept=".pdf,.csv,.txt,.png,.jpg,.jpeg,.webp" onChange={(event) => selectAttachment(event.target.files?.[0])} /><Paperclip size={15} /><span>Attach</span></label>
                  <button type="button" className="composer-tool voice-mode-trigger" onClick={() => { setVoiceOpen(true); setError('') }}><Mic size={14} /><span>Voice mode</span></button>
                  <button type="button" className="composer-tool complaint-trigger" disabled={!draft.trim() || assistantMode !== 'demo'} onClick={logComplaint}><FilePlus2 size={14} /><span>Log case</span></button>
                  <button type="button" className="send-button" aria-label="Send message" disabled={sending || (!draft.trim() && !attachment)} onClick={() => void sendMessage()}><ArrowUp size={16} /></button>
                </div>
              </div>
              <p className="assistant-disclaimer">{assistantMode === 'live' ? 'Live assistant · case-scoped evidence · attachments are not sent.' : 'Local demonstration only · Attachments are previewed, not uploaded or analyzed.'}</p>
            </div>
          </>}
          {error && voiceOpen && <div className="assistant-error voice-error" role="alert">{error}</div>}
        </section>
      </>}
    </>
  )
}
