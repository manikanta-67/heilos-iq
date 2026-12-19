export type StoredChatAttachment = {
  name: string
  size: number
  type: string
}

export type StoredChatEvidence = { id: string; label: string }

export type StoredChatMessage = {
  role: 'user' | 'assistant'
  content: string
  time: string
  attachment?: StoredChatAttachment
  evidence?: StoredChatEvidence[]
  status?: 'persisted-memory-queued'
}

const MAX_STORAGE_LENGTH = 500_000
const MAX_MESSAGES = 80
const MAX_CONTENT_LENGTH = 4_000
const MAX_TIME_LENGTH = 40
const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024
const ALLOWED_ATTACHMENT_TYPES = new Set(['application/pdf', 'text/csv', 'text/plain', 'image/png', 'image/jpeg', 'image/webp'])

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isStoredChatMessage(value: unknown): value is StoredChatMessage {
  if (!isObject(value)) return false
  if ((value.role !== 'user' && value.role !== 'assistant')
    || typeof value.content !== 'string' || value.content.length > MAX_CONTENT_LENGTH
    || typeof value.time !== 'string' || value.time.trim().length === 0 || value.time.length > MAX_TIME_LENGTH) return false
  if (value.status !== undefined && value.status !== 'persisted-memory-queued') return false
  if (value.evidence !== undefined) {
    if (!Array.isArray(value.evidence) || value.evidence.length > 20) return false
    if (!value.evidence.every((entry) => isObject(entry)
      && typeof entry.id === 'string' && entry.id.length > 0 && entry.id.length <= 80
      && typeof entry.label === 'string' && entry.label.length > 0 && entry.label.length <= 240)) return false
  }
  if (value.attachment === undefined) return true
  if (!isObject(value.attachment)) return false
  const attachment = value.attachment
  return typeof attachment.name === 'string' && attachment.name.trim().length > 0 && attachment.name.length <= 255
    && Number.isSafeInteger(attachment.size) && (attachment.size as number) >= 0 && (attachment.size as number) <= MAX_ATTACHMENT_SIZE
    && typeof attachment.type === 'string' && ALLOWED_ATTACHMENT_TYPES.has(attachment.type)
}

/** Parse local assistant history as untrusted browser data. */
export function parseAssistantHistory(raw: string | null): StoredChatMessage[] {
  if (!raw || raw.length > MAX_STORAGE_LENGTH) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isStoredChatMessage).slice(-MAX_MESSAGES)
  } catch {
    return []
  }
}

/** Keep both the message count and the encoded browser-storage payload bounded. */
export function serializeAssistantHistory(value: unknown): string {
  const messages = Array.isArray(value) ? value.filter(isStoredChatMessage).slice(-MAX_MESSAGES) : []
  let serialized = JSON.stringify(messages)
  // Control characters can expand into six-character JSON escapes. Remove the
  // oldest entries until the actual encoded payload fits the read-time limit.
  while (serialized.length > MAX_STORAGE_LENGTH && messages.length > 0) {
    messages.shift()
    serialized = JSON.stringify(messages)
  }
  return serialized.length <= MAX_STORAGE_LENGTH ? serialized : '[]'
}

export const MAX_CHAT_ATTACHMENT_SIZE = MAX_ATTACHMENT_SIZE
