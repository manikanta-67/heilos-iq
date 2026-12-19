export type InboxThreadMessage = {
  id: string
  role: 'customer' | 'agent'
  author: string
  time: string
  text: string
}

export type InboxThreadHistory = Record<string, InboxThreadMessage[]>

const MAX_STORAGE_LENGTH = 500_000
const MAX_THREADS = 80
const MAX_MESSAGES_PER_THREAD = 40
const MAX_TOTAL_MESSAGES = 400
const MAX_MESSAGE_TEXT = 8_000
const MAX_TOTAL_TEXT = 200_000

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isThreadMessage(value: unknown): value is InboxThreadMessage {
  if (!isObject(value)) return false
  return typeof value.id === 'string' && value.id.trim().length > 0 && value.id.length <= 120
    && (value.role === 'customer' || value.role === 'agent')
    && typeof value.author === 'string' && value.author.trim().length > 0 && value.author.length <= 120
    && typeof value.time === 'string' && value.time.trim().length > 0 && value.time.length <= 80
    && typeof value.text === 'string' && value.text.length <= MAX_MESSAGE_TEXT
}

/** Parse inbox history defensively; malformed or oversized browser storage is discarded. */
export function parseInboxThreadHistory(raw: string | null): InboxThreadHistory {
  if (!raw || raw.length > MAX_STORAGE_LENGTH) return {}
  try {
    return normalizeInboxThreadHistory(JSON.parse(raw) as unknown)
  } catch {
    return {}
  }
}

/** Bound the total thread count, per-thread messages, total messages and text volume. */
export function normalizeInboxThreadHistory(value: unknown): InboxThreadHistory {
  if (!isObject(value)) return {}
  const entries = Object.entries(value).slice(-MAX_THREADS)
  const history: InboxThreadHistory = {}
  let totalMessages = 0
  let remainingText = MAX_TOTAL_TEXT

  for (const [threadId, rawMessages] of entries) {
    if (!threadId.trim() || threadId.length > 80 || ['__proto__', 'prototype', 'constructor'].includes(threadId) || !Array.isArray(rawMessages)) continue
    const recentMessages = rawMessages.slice(-MAX_MESSAGES_PER_THREAD)
    const messages: InboxThreadMessage[] = []

    for (const candidate of recentMessages) {
      if (totalMessages >= MAX_TOTAL_MESSAGES) break
      if (!isThreadMessage(candidate)) continue
      const textLength = candidate.text.length
      if (textLength > remainingText) continue
      messages.push(candidate)
      totalMessages += 1
      remainingText -= textLength
    }

    if (messages.length) history[threadId] = messages
    if (totalMessages >= MAX_TOTAL_MESSAGES || remainingText <= 0) break
  }

  return history
}

/** Serialize only the bounded representation that is safe to keep in localStorage. */
export function serializeInboxThreadHistory(value: unknown): string {
  const bounded = normalizeInboxThreadHistory(value)
  let serialized = JSON.stringify(bounded)

  // JSON escaping can expand control characters; preserve newest messages while
  // keeping the actual serialized value inside the storage read limit.
  while (serialized.length > MAX_STORAGE_LENGTH) {
    const oldestThread = Object.keys(bounded)[0]
    if (!oldestThread) return '{}'
    const messages = bounded[oldestThread]
    if (messages?.length) messages.shift()
    if (!messages?.length) delete bounded[oldestThread]
    serialized = JSON.stringify(bounded)
  }

  return serialized
}
