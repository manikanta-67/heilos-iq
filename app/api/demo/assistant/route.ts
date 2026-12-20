import type { NextRequest } from 'next/server'
import { cleanText, jsonError, jsonOk, readJsonBody, requirePreviewOrigin, withPreviewCors, previewCorsOptions } from '@/lib/server/http'
import { createGroundedResponse, GeminiGenerateContentError } from '@/lib/server/gemini-generate-content'
import { retainSyntheticScenario, recallSyntheticScenario } from '@/lib/server/hindsight'
import { HINDSIGHT_DEMO_CASE_ID, HINDSIGHT_DEMO_CUSTOMER, HINDSIGHT_DEMO_DOCUMENT_ID, HINDSIGHT_DEMO_SHIPMENT } from '@/lib/hindsight-demo-scope'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

let windowStartedAt = 0
let requestCount = 0
let seedPromise: Promise<void> | null = null
const WINDOW_MS = 60_000
const MAX_REQUESTS_PER_WINDOW = 18

function allowDemoRequest() {
  const now = Date.now()
  if (now - windowStartedAt >= WINDOW_MS) {
    windowStartedAt = now
    requestCount = 0
  }
  if (requestCount >= MAX_REQUESTS_PER_WINDOW) return false
  requestCount += 1
  return true
}

function respond(request: NextRequest, response: ReturnType<typeof jsonOk> | ReturnType<typeof jsonError>) {
  return withPreviewCors(response, request)
}

async function getSyntheticMemories() {
  if (!seedPromise) {
    seedPromise = retainSyntheticScenario().then(() => undefined).catch((error) => {
      seedPromise = null
      throw error
    })
  }
  await seedPromise
  return recallSyntheticScenario()
}

function geminiErrorMessage(code: string) {
  switch (code) {
    case 'GEMINI_NOT_CONFIGURED': return 'Gemini API key is missing from the server configuration.'
    case 'GEMINI_MODEL_NOT_CONFIGURED': return 'The Gemini model is missing from the server configuration.'
    case 'GEMINI_AUTH_FAILED': return 'Gemini rejected the server credential. Check the server-side API key.'
    case 'GEMINI_MODEL_UNAVAILABLE': return 'The configured Gemini model is unavailable to this API project.'
    case 'GEMINI_RATE_LIMITED': return 'Gemini is rate-limiting requests. Please retry shortly.'
    case 'GEMINI_CONNECTION_FAILED': return 'The application server could not connect to Gemini.'
    default: return 'Gemini could not complete a valid response. Please retry.'
  }
}

export async function OPTIONS(request: NextRequest) {
  return previewCorsOptions(request)
}

export async function POST(request: NextRequest) {
  if (!requirePreviewOrigin(request)) return respond(request, jsonError('CSRF_REJECTED', 'The request origin could not be verified.', 403))
  const body = await readJsonBody(request, 4_096)
  if (!body) return respond(request, jsonError('INVALID_JSON', 'A valid JSON request body is required.', 400))
  const question = cleanText(body.question, 1_500)
  if (!question || question.length < 2) return respond(request, jsonError('INVALID_QUESTION', 'Enter a question about the fictional support scenario.', 400))
  if (!allowDemoRequest()) return respond(request, jsonError('RATE_LIMITED', 'The public AI preview is busy. Please retry in one minute.', 429))

  let hindsightMemories: Array<{ type: string; text: string }> = []
  let memoryStatus: 'available' | 'unavailable' = 'unavailable'
  try {
    const recalled = await getSyntheticMemories()
    if (!recalled.memories.length) throw new Error('HINDSIGHT_RECALL_EMPTY')
    hindsightMemories = recalled.memories.slice(0, 8).map((memory) => ({ type: memory.type, text: memory.text }))
    memoryStatus = 'available'
  } catch {
    memoryStatus = 'unavailable'
  }

  const evidenceLabels = new Map<string, string>([
    [HINDSIGHT_DEMO_CASE_ID, `Synthetic case ${HINDSIGHT_DEMO_CASE_ID}`],
    [HINDSIGHT_DEMO_DOCUMENT_ID, 'Verified synthetic Hindsight fixture'],
  ])

  try {
    const generated = await createGroundedResponse({
      customer: { name: HINDSIGHT_DEMO_CUSTOMER, source_id: HINDSIGHT_DEMO_DOCUMENT_ID },
      case: {
        source_id: HINDSIGHT_DEMO_CASE_ID,
        reference: HINDSIGHT_DEMO_CASE_ID,
        subject: `Replacement shipment ${HINDSIGHT_DEMO_SHIPMENT} delivery-window update`,
        priority: 'high',
        status: 'pending verification',
        created_at: '2026-12-17T04:30:00.000Z',
        updated_at: '2026-12-18T04:30:00.000Z',
      },
      conversation: {
        subject: 'Replacement shipment delivery update',
        channel: 'web',
        status: 'open',
        last_message_at: '2026-12-18T04:30:00.000Z',
      },
      recent_messages: [{
        source_id: HINDSIGHT_DEMO_DOCUMENT_ID,
        sender_type: 'customer',
        body: `Can you update me on replacement shipment ${HINDSIGHT_DEMO_SHIPMENT}?`,
        created_at: '2026-12-18T04:30:00.000Z',
      }],
      verified_hindsight_memories: hindsightMemories.map((memory) => ({
        memory_type: memory.type,
        source_id: HINDSIGHT_DEMO_DOCUMENT_ID,
        memory_text: memory.text,
      })),
      question,
    })

    const evidenceIds = [...new Set(generated.evidenceIds)]
    if (evidenceIds.some((id) => !evidenceLabels.has(id))) {
      return respond(request, jsonError('EVIDENCE_VALIDATION_FAILED', 'The assistant returned an unverified source reference.', 502))
    }
    const evidence = evidenceIds.map((id) => ({ id, label: evidenceLabels.get(id) ?? 'Verified synthetic source' }))
    return respond(request, jsonOk({
      answer: generated.answer,
      evidence,
      model: generated.model,
      memoryStatus,
      memoryNote: memoryStatus === 'available'
        ? 'Hindsight retained the fixed synthetic scenario and returned its memories.'
        : 'Hindsight is not available; this answer used only the fixed synthetic case record.',
    }))
  } catch (cause) {
    if (cause instanceof GeminiGenerateContentError) {
      return respond(request, jsonError(cause.code, geminiErrorMessage(cause.code), cause.status))
    }
    return respond(request, jsonError('ASSISTANT_UNAVAILABLE', 'The Gemini assistant could not complete this request.', 503))
  }
}
