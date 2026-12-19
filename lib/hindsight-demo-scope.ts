/**
 * Pure scope and payload rules for the fixed fictional Hindsight benchmark.
 * Keep this module dependency-free so the exact provider boundary can be
 * regression-tested without credentials or a live Hindsight service.
 */

export const HINDSIGHT_DEMO_DATASET = 'heilos-recalliq-synthetic-v1'
export const HINDSIGHT_DEMO_CUSTOMER = 'Marlow & Finch'
export const HINDSIGHT_DEMO_CASE_ID = 'RI-2048'
export const HINDSIGHT_DEMO_SHIPMENT = '8831'
export const HINDSIGHT_DEMO_BANK_NAME = 'HEILOS RecallIQ Synthetic Demo'
export const HINDSIGHT_DEMO_BANK_PREFIX = 'heilos-recalliq-synthetic-'
export const HINDSIGHT_DEMO_DOCUMENT_ID = 'heilos-recalliq-synthetic-v1-marlow-ri-2048'
export const HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER = 'Never store real customer data in this demonstration bank.'

export const HINDSIGHT_DEMO_TAGS = Object.freeze([
  'environment:synthetic-demo',
  `dataset:${HINDSIGHT_DEMO_DATASET}`,
  'customer:marlow-finch',
  'case:ri-2048',
]) as readonly string[]

export type HindsightDemoRetainInput = {
  content: string
  timestamp: string
}

export type HindsightDemoProviderMemory = {
  id?: unknown
  type?: unknown
  text?: unknown
  metadata?: unknown
  document_metadata?: unknown
  tags?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isDedicatedHindsightDemoBankId(value: string): boolean {
  return /^heilos-recalliq-synthetic-[a-z0-9](?:[a-z0-9-]{2,40})$/i.test(value)
}

/** Only HTTPS endpoints are accepted, except explicit local development loopback. */
export function isAllowedHindsightBaseUrl(value: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(value.trim())
  } catch {
    return false
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return false
  if (!parsed.hostname) return false
  if (parsed.protocol === 'https:') return true
  const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
  return parsed.protocol === 'http:' && loopbackHosts.has(parsed.hostname.toLowerCase())
}

/** Build the exact single-document request used for repeatable demo retains. */
export function buildHindsightDemoRetainPayload(input: HindsightDemoRetainInput) {
  return {
    items: [{
      content: input.content,
      context: 'HEILOS RecallIQ synthetic customer-support continuity fixture',
      timestamp: input.timestamp,
      document_id: HINDSIGHT_DEMO_DOCUMENT_ID,
      metadata: {
        dataset: HINDSIGHT_DEMO_DATASET,
        customer: HINDSIGHT_DEMO_CUSTOMER,
        caseId: HINDSIGHT_DEMO_CASE_ID,
        shipment: HINDSIGHT_DEMO_SHIPMENT,
        scope: 'synthetic-demo-only',
      },
      tags: [...HINDSIGHT_DEMO_TAGS],
    }],
    async: false,
  } as const
}

/**
 * Strictly require every scenario tag. `all_strict` excludes untagged facts;
 * the empty-tag-list behaviour is intentionally never used here.
 */
export function buildHindsightDemoRecallPayload(query: string) {
  return {
    query,
    tags: [...HINDSIGHT_DEMO_TAGS],
    tags_match: 'all_strict',
    budget: 'mid',
    max_tokens: 1_200,
  } as const
}

/** A provider response is success only with every documented synchronous field. */
export function isHindsightDemoRetainAcknowledgement(value: unknown, expectedBankId: string): boolean {
  if (!isRecord(value)) return false
  return value.success === true
    && value.bank_id === expectedBankId
    && value.items_count === 1
    && value.async === false
}

/** Validate the configured provider bank itself, not only its environment ID prefix. */
export function isDedicatedHindsightDemoBankProfile(value: unknown, expectedBankId: string): boolean {
  if (!isRecord(value) || !isDedicatedHindsightDemoBankId(expectedBankId)) return false
  return value.bank_id === expectedBankId
    && value.name === HINDSIGHT_DEMO_BANK_NAME
    && typeof value.background === 'string'
    && value.background.includes(HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER)
}

/**
 * Post-filter provider results as a second privacy boundary. A recalled result
 * must carry the exact dataset/customer/case metadata and every required tag.
 * Conflicting metadata in the memory and document envelopes fails closed.
 */
export function hasHindsightDemoScope(memory: HindsightDemoProviderMemory): boolean {
  // If the provider supplies an envelope, it must be a well-formed object.
  // Silently ignoring malformed secondary provenance would create a fail-open path.
  if (memory.metadata !== undefined && memory.metadata !== null && !isRecord(memory.metadata)) return false
  if (memory.document_metadata !== undefined && memory.document_metadata !== null && !isRecord(memory.document_metadata)) return false
  const metadataEnvelopes = [memory.metadata, memory.document_metadata].filter(isRecord)
  if (metadataEnvelopes.length === 0) return false

  const expected: Readonly<Record<string, string>> = {
    dataset: HINDSIGHT_DEMO_DATASET,
    customer: HINDSIGHT_DEMO_CUSTOMER,
    caseId: HINDSIGHT_DEMO_CASE_ID,
  }

  for (const [key, expectedValue] of Object.entries(expected)) {
    const observedValues: string[] = []
    for (const metadata of metadataEnvelopes) {
      if (!(key in metadata)) continue
      const value = metadata[key]
      if (typeof value !== 'string' || value !== expectedValue) return false
      observedValues.push(value)
    }
    if (observedValues.length === 0) return false
  }

  if (!Array.isArray(memory.tags)) return false
  const tags = new Set(memory.tags.filter((tag): tag is string => typeof tag === 'string'))
  return HINDSIGHT_DEMO_TAGS.every((requiredTag) => tags.has(requiredTag))
}

/** A public result is created only after provider metadata and tag checks pass. */
export function toScopedHindsightDemoMemory(memory: HindsightDemoProviderMemory): {
  id?: string
  type: string
  text: string
  scopeVerified: true
} | null {
  if (!hasHindsightDemoScope(memory) || typeof memory.id !== 'string' || memory.id.trim().length === 0 || typeof memory.text !== 'string' || memory.text.trim().length === 0 || typeof memory.type !== 'string' || !['world', 'experience', 'observation'].includes(memory.type)) {
    return null
  }
  return {
    ...(typeof memory.id === 'string' ? { id: memory.id.slice(0, 160) } : {}),
    type: memory.type.slice(0, 40),
    text: memory.text.slice(0, 1_800),
    scopeVerified: true,
  }
}
