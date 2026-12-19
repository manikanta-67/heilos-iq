import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { formatCommitmentDue } from '@/lib/commitment-logic'

export type MemoryImpactMemory = {
  id?: string
  type: string
  text: string
  /** Set only by the server after Hindsight tags and metadata are verified. */
  scopeVerified?: boolean
}
export type MemoryImpactFactKey = 'customer' | 'case' | 'shipment' | 'owner' | 'commitment' | 'deadline' | 'previous-attempt' | 'verification-gap'
export type MemoryImpactMatchSource =
  | 'Current message'
  | 'Hindsight'
  | 'Structured sample record'
  | 'Current message + Hindsight'
  | 'Current message + Structured sample record'
  | 'Hindsight + Structured sample record'
  | 'Current message + Hindsight + Structured sample record'
  | 'Not found'
export type MemoryImpactFact = {
  key: MemoryImpactFactKey
  label: string
  expected: string
  matched: boolean
  matchedBy: MemoryImpactMatchSource
  evidence: string[]
}
export type MemoryImpactArm = {
  id: 'message-only' | 'hindsight' | 'hindsight-structured'
  title: string
  facts: MemoryImpactFact[]
  matchedFacts: number
  totalFacts: number
  coveragePercent: number
  scenarioScopedMemoryCount: number
  relevantMemoryCount: number
  irrelevantMemoryCount: number
  outOfScopeMemoryCount: number
  insufficientMemoryCount: number
  relevancePrecisionPercent: number | null
  summary: string
  boundary: string
}
export type MemoryImpactEvaluation = {
  scenarioId: string
  question: string
  evaluatedAt: string
  memoryCount: number
  memoryEvidence: MemoryImpactMemory[]
  arms: [MemoryImpactArm, MemoryImpactArm, MemoryImpactArm]
  methodology: string[]
}

const CURRENT_MESSAGE = 'Will replacement shipment 8831 arrive before our receiving team leaves Friday?'

const FACTS: ReadonlyArray<{ key: MemoryImpactFactKey; label: string; expected: string; pattern: RegExp }> = [
  { key: 'customer', label: 'Customer identity', expected: 'Marlow & Finch', pattern: /marlow\s*(?:&|and)\s*finch/i },
  { key: 'case', label: 'Case reference', expected: 'RI-2048', pattern: /ri[-\s]?2048/i },
  { key: 'shipment', label: 'Shipment reference', expected: '8831', pattern: /\b8831\b/i },
  { key: 'owner', label: 'Follow-up owner', expected: 'Nina Patel (or N. Patel)', pattern: /nina\s+patel|n\.?\s*patel/i },
  { key: 'commitment', label: 'Recorded commitment', expected: 'Confirm replacement shipment', pattern: /confirm\s+replacement\s+shipment/i },
  { key: 'deadline', label: 'Recorded due date', expected: '18 December 2026, 10:00 IST', pattern: /2026-12-18|18\s+dec(?:ember)?\s*,?\s*2026|dec(?:ember)?\s+18(?:,|\s)+\s*2026/i },
  { key: 'previous-attempt', label: 'Previous troubleshooting attempts', expected: 'Carrier status scan requested; replacement dispatch reference checked; neither independently verifies delivery', pattern: /requested carrier status scan|carrier status scan.*(?:failed|unavailable)|checked replacement dispatch reference/i },
  { key: 'verification-gap', label: 'Verification boundary', expected: 'A current carrier scan is still required; delivery is not verified', pattern: /(?:still\s+required|unavailable|missing).*carrier\s+scan|carrier\s+scan.*(?:still\s+required|unavailable|missing)|not\s+(?:yet\s+)?verified|unverified|do\s+not\s+claim\s+delivery|not\s+independent\s+delivery\s+evidence/i },
]

function structuredContext(customer: CustomerRecord | null, records: RecordRow[], commitments: CommitmentRecord[]): string[] {
  const facts: string[] = []
  if (customer) facts.push(`Customer ${customer.name}. Relationship owner ${customer.owner}.`)
  for (const record of records) {
    facts.push(`Case ${record.id}. ${record.title}. Customer ${record.customer}. Detail ${record.detail}. Owner ${record.owner}. Status ${record.status}.`)
    if (record.sources?.length) facts.push(`Evidence references for ${record.id}: ${record.sources.join('; ')}.`)
    for (const attempt of record.attempts ?? []) {
      facts.push(`Troubleshooting attempt ${attempt.id} for ${record.id}: ${attempt.action}. Outcome ${attempt.outcome}. Detail ${attempt.detail}. Actor ${attempt.actor}.`)
    }
  }
  for (const item of commitments) {
    facts.push(`Commitment ${item.promise}. Customer ${item.customer}. Owner ${item.owner}. Due ${formatCommitmentDue(item)}. Stored status ${item.status}.`)
  }
  return facts
}

/**
 * Match a benchmark fact only when its local clause does not negate, reject,
 * or supersede the matched phrase. This is a conservative lexical guard, not
 * a semantic entailment model; ambiguous cases remain uncredited.
 */
function hasPositiveFactAssertion(text: string, pattern: RegExp): boolean {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  const searchablePattern = new RegExp(pattern.source, flags)
  for (const match of text.matchAll(searchablePattern)) {
    if (match.index === undefined) continue
    const clauseStart = Math.max(
      text.lastIndexOf('.', match.index - 1),
      text.lastIndexOf(';', match.index - 1),
      text.lastIndexOf('!', match.index - 1),
      text.lastIndexOf('?', match.index - 1),
      text.lastIndexOf('\n', match.index - 1),
    ) + 1
    const before = text.slice(Math.max(clauseStart, match.index - 72), match.index)
    const after = text.slice(match.index + match[0].length, Math.min(text.length, match.index + match[0].length + 72))
    const negativeBefore = /\b(?:not|never|no longer|without|isn['’]?t|aren['’]?t|wasn['’]?t|weren['’]?t|cannot|can['’]?t|doesn['’]?t|don['’]?t|didn['’]?t|hasn['’]?t|haven['’]?t|no)\b[^.!?;\n]{0,64}$/i.test(before)
    const explicitlyRejectedAfter = /^\s*(?:is not|was not|isn't|wasn't|is no longer|was no longer|has been cancelled|has been canceled|is invalid|was incorrect|is incorrect|was superseded|was replaced|(?:was|is)\s+(?:the\s+)?(?:former|previous|past)\s+owner|was\s+previously\s+assigned)\b/i.test(after)
    if (!negativeBefore && !explicitlyRejectedAfter) return true
  }
  return false
}

/**
 * Determine whether a result belongs to the exact synthetic scenario. Provider
 * results must carry scopeVerified=true from the backend metadata/tag guard.
 * The text-anchor fallback exists only for legacy, dependency-free fixtures;
 * the live Memory Lab normalises all provider rows to an explicit boolean.
 */
export function isMemoryScenarioScoped(memory: MemoryImpactMemory): boolean {
  if (typeof memory.scopeVerified === 'boolean') return memory.scopeVerified
  return FACTS[0] !== undefined && FACTS[1] !== undefined
    && hasPositiveFactAssertion(memory.text, FACTS[0].pattern)
    && hasPositiveFactAssertion(memory.text, FACTS[1].pattern)
}

/**
 * Customer+case anchors and shipment 8831 are already present in the prompt.
 * A memory only counts as useful when it contributes a historical fact that
 * the current message did not already provide.
 */
export function isMemoryRelevantToScenario(memory: MemoryImpactMemory): boolean {
  return isMemoryScenarioScoped(memory) && FACTS.slice(3).some((fact) => hasPositiveFactAssertion(memory.text, fact.pattern))
}

function matchFacts(
  arm: MemoryImpactArm['id'],
  memories: MemoryImpactMemory[],
  structured: string[],
): MemoryImpactFact[] {
  const messageTexts = [CURRENT_MESSAGE]
  const memoryTexts = arm === 'message-only' ? [] : memories.map((item) => item.text)
  const structuredTexts = arm === 'hindsight-structured' ? structured : []

  return FACTS.map((fact) => {
    const messageEvidence = messageTexts.filter((text) => hasPositiveFactAssertion(text, fact.pattern))
    const memoryEvidence = memoryTexts.filter((text) => hasPositiveFactAssertion(text, fact.pattern))
    const structuredEvidence = structuredTexts.filter((text) => hasPositiveFactAssertion(text, fact.pattern))
    const sources: string[] = []
    if (messageEvidence.length) sources.push('Current message')
    if (memoryEvidence.length) sources.push('Hindsight')
    if (structuredEvidence.length) sources.push('Structured sample record')
    const evidence = [...messageEvidence, ...memoryEvidence, ...structuredEvidence].slice(0, 3)
    return {
      key: fact.key,
      label: fact.label,
      expected: fact.expected,
      matched: sources.length > 0,
      matchedBy: (sources.length ? sources.join(' + ') : 'Not found') as MemoryImpactMatchSource,
      evidence,
    }
  })
}

function describeArm(id: MemoryImpactArm['id'], facts: MemoryImpactFact[]): string {
  const matched = facts.filter((item) => item.matched)
  if (id === 'message-only') {
    return 'The current message identifies shipment 8831, but does not establish the customer history, previous attempts, approved commitment, delivery date or live carrier status. Ask for the latest carrier event before giving an ETA or confirming delivery.'
  }
  if (matched.length <= 1) {
    return 'The returned context did not establish additional historical benchmark facts beyond the shipment reference already present in the current message. Do not infer an owner, commitment or delivery outcome.'
  }
  const context = matched.filter((item) => item.key !== 'shipment').map((item) => `${item.label}: ${item.expected}`).join(' · ')
  const verificationFound = facts.find((item) => item.key === 'verification-gap')?.matched ?? false
  return `${context || 'No additional historical context was established'}. ${verificationFound ? 'The retrieved context preserves the verification boundary: a current carrier scan is still required.' : 'The retrieved context does not establish a current delivery event; verify the carrier status before making a delivery claim.'}`
}

/**
 * Evaluate retrieval coverage against a fixed synthetic scenario. The baseline
 * includes the information genuinely present in the new message (shipment 8831)
 * but no historical memory or structured business record. This avoids unfairly
 * scoring the baseline as if it did not see the customer's message.
 */
export function evaluateMemoryImpact(input: {
  memories: MemoryImpactMemory[]
  customer: CustomerRecord | null
  records: RecordRow[]
  commitments: CommitmentRecord[]
  evaluatedAt?: string
}): MemoryImpactEvaluation {
  const scopedRecords = input.records.filter((item) => item.customer.trim().toLowerCase() === 'marlow & finch' && item.id === 'RI-2048')
  const scopedCommitments = input.commitments.filter((item) => item.customer.trim().toLowerCase() === 'marlow & finch' && /confirm replacement shipment/i.test(item.promise))
  const scopedCustomer = input.customer?.name.trim().toLowerCase() === 'marlow & finch' ? input.customer : null
  const structured = structuredContext(scopedCustomer, scopedRecords, scopedCommitments)
  const scenarioScopedMemories = input.memories.filter(isMemoryScenarioScoped)
  const relevantMemories = scenarioScopedMemories.filter(isMemoryRelevantToScenario)
  const outOfScopeMemoryCount = input.memories.length - scenarioScopedMemories.length
  const insufficientMemoryCount = scenarioScopedMemories.length - relevantMemories.length

  const arms = (['message-only', 'hindsight', 'hindsight-structured'] as const).map((id) => {
    const providerMemories = id === 'message-only' ? [] : relevantMemories
    const facts = matchFacts(id, providerMemories, structured)
    const matchedFacts = facts.filter((item) => item.matched).length
    const scenarioScopedMemoryCount = id === 'message-only' ? 0 : scenarioScopedMemories.length
    const relevantMemoryCount = id === 'message-only' ? 0 : relevantMemories.length
    const irrelevantMemoryCount = id === 'message-only' ? 0 : Math.max(0, input.memories.length - relevantMemoryCount)
    return {
      id,
      title: id === 'message-only' ? 'A · Current message only' : id === 'hindsight' ? 'B · Hindsight memory' : 'C · Hindsight + structured sample data',
      facts,
      matchedFacts,
      totalFacts: FACTS.length,
      coveragePercent: Math.round((matchedFacts / FACTS.length) * 100),
      scenarioScopedMemoryCount,
      relevantMemoryCount,
      irrelevantMemoryCount,
      outOfScopeMemoryCount: id === 'message-only' ? 0 : outOfScopeMemoryCount,
      insufficientMemoryCount: id === 'message-only' ? 0 : insufficientMemoryCount,
      relevancePrecisionPercent: id === 'message-only' || input.memories.length === 0
        ? null
        : Math.round((relevantMemoryCount / input.memories.length) * 100),
      summary: describeArm(id, facts),
      boundary: id === 'message-only'
        ? 'Uses only the current customer message. The shipment reference is visible in that message; no historical context is supplied.'
        : id === 'hindsight'
          ? 'Uses only actual provider-returned memory text that passes strict synthetic dataset, customer, case and tag checks, and contains at least one benchmark fact.'
          : 'Combines scope-verified Hindsight evidence with the matching fictional browser-local customer, case, troubleshooting-attempt and commitment records. This is not a Supabase production query.',
    }
  }) as [MemoryImpactArm, MemoryImpactArm, MemoryImpactArm]

  return {
    scenarioId: 'MF-DELIVERY-042',
    question: CURRENT_MESSAGE,
    evaluatedAt: input.evaluatedAt ?? new Date().toISOString(),
    memoryCount: input.memories.length,
    memoryEvidence: input.memories,
    arms,
    methodology: [
      'The same fixed customer question and eight predefined ground-truth fields are used for all three arms.',
      'The current-message baseline receives the actual question text, including shipment reference 8831. It does not receive customer identity, case history, previous attempts, commitments or provider memories.',
      'The Hindsight arm uses only actual provider-returned memory text whose exact synthetic dataset, customer, case metadata and all required strict tags were verified by the server. It must also contain at least one substantive benchmark fact to count as relevant.',
      'Customer+case anchors alone are not counted as useful retrieval. Out-of-scope results and same-scenario results containing only prompt-known anchors/shipment data are reported as insufficient and excluded from relevance precision and fact matching.',
      'The combined arm adds only the matching fictional customer, case, troubleshooting-attempt and commitment records available in the browser-local sample workspace.',
      'Fact matching applies a conservative local-clause negation/supersession guard. Ambiguous statements are not credited; this is still lexical benchmark matching, not semantic entailment or a truth guarantee.',
      'Coverage is exact-pattern retrieval coverage, not semantic accuracy, model quality, customer outcome improvement or a production KPI. Unsupported-claim rate and response quality remain unmeasured.',
    ],
  }
}
