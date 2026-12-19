import { isValidIsoInstant } from '@/lib/iso-time'

export const RESPONSE_GROUNDING_POLICY_VERSION = 'response-grounding-v3-clause-timezone' as const

export type GroundingCapability = 'delivery' | 'refund' | 'resolution' | 'commitment'

export type GroundingSource = {
  id: string
  capability: GroundingCapability
  verified: boolean
  approved: boolean
  dueAt?: string
  timezone?: string
  summary?: string
}

export type GroundingClaim = {
  kind: string
  text: string
  source_ids: string[]
}

export type GroundingFinding = {
  code: string
  capability: GroundingCapability
  excerpt: string
  reason: string
}

export type GroundingReport = {
  ok: boolean
  findings: GroundingFinding[]
  checkedClaims: number
}

type Detector = {
  capability: GroundingCapability
  pattern: RegExp
  code: string
  reason: string
}

const DETECTORS: Detector[] = [
  {
    capability: 'delivery',
    pattern: /\b(?:delivered|delivery\s+(?:was|has been|is)\s+(?:completed|confirmed)|received\s+(?:by|at)\s+(?:you|your address)|arrived\s+at\s+your\s+(?:address|door)|reached\s+your\s+(?:address|door)|(?:parcel|package|shipment|order)\s+(?:has been|was|is)\s+(?:delivered|received|arrived)|(?:your|the)\s+(?:parcel|package|shipment|order)\s+(?:has|have)\s+arrived|proof\s+of\s+delivery)\b/i,
    code: 'UNSUPPORTED_DELIVERY_ASSERTION',
    reason: 'A delivery assertion requires a verified delivery, carrier, tracking, receipt or proof-of-delivery source.',
  },
  {
    capability: 'refund',
    pattern: /\b(?:refund\s+(?:(?:is\s+(?:currently\s+)?being)|has been|was|is)\s+(?:processed|issued|initiated|approved|completed|confirmed|sent)|(?:we|we have|we\x27ve|you have been)\s+refunded|(?:processed|issued|initiated|approved|completed|sent)\s+(?:your\s+)?refund|(?:we|we have|we\x27ve)\s+sent\s+(?:your\s+)?refund|reimbursed|credited\s+back|payment\s+(?:was|has been)\s+reversed|money\s+(?:was|has been)\s+returned|(?:your\s+)?refund\s+(?:is|has been)\s+(?:on its way|in your account))\b/i,
    code: 'UNSUPPORTED_REFUND_ASSERTION',
    reason: 'A refund assertion requires verified payment, refund, credit, transaction or reversal evidence.',
  },
  {
    capability: 'resolution',
    pattern: /\b(?:(?:issue|case|ticket|problem)\s+(?:is|has been|was)\s+(?:resolved|closed|fixed|sorted|taken care of)|(?:this|it|the issue|the case|the problem)\s+(?:is|has been|was)\s+(?:all\s+)?(?:sorted|taken care of|fixed)|(?:we|our team)\s+(?:have|has|successfully)\s+(?:resolved|fixed|closed|sorted)\s+(?:the\s+)?(?:issue|case|ticket|problem)|(?:we|our team)\s+(?:have|has)\s+fixed\s+it|it\s+is\s+all\s+fixed)\b/i,
    code: 'UNSUPPORTED_RESOLUTION_ASSERTION',
    reason: 'A resolution assertion requires a verified resolution record with linked verified evidence.',
  },
  {
    capability: 'commitment',
    pattern: /\b(?:(?:we|i)(?:\s+(?:will|shall)|\x27ll)\s+(?:deliver|refund|replace|ship|dispatch|resolve|complete|contact|call|confirm|send|arrive|get back to you)|(?:we|i)\s+(?:can|expect to|plan to|intend to|are going to)\s+(?:deliver|refund|replace|ship|dispatch|resolve|complete|contact|call|confirm|send|arrange)|(?:we|our team)\s+(?:expect|anticipate)\s+(?:your|the)\s+(?:order|parcel|package|shipment|replacement)\s+to\s+(?:arrive|reach you|be delivered)|(?:we|our team)\s+(?:will|shall)\s+have\s+(?:the\s+)?(?:issue|case|ticket|problem)\s+(?:resolved|fixed|closed|sorted)|(?:the|your)\s+(?:issue|case|ticket|problem)\s+(?:will|should|is expected to|is scheduled to)\s+(?:be\s+)?(?:resolved|fixed|closed|sorted)|(?:we|i)(?:\s+(?:will|shall)|\x27ll)\s+(?:make sure|ensure)\b|(?:we|i)\s+(?:guarantee|promise|commit to)|(?:we|i)(?:\s+(?:will|shall)|\x27ll)\s+(?:process|issue|arrange)\s+(?:your\s+)?refund|you(?:\s+will|\x27ll|\s+should)\s+receive\s+(?:a\s+)?(?:refund|replacement|shipment)|(?:your|the)\s+refund\s+(?:will|should|is scheduled to)\s+be\s+(?:processed|issued|approved|credited|returned)|(?:your|the)\s+(?:order|parcel|package|shipment|replacement(?:\s+shipment)?|refund)\s+(?:will|should|is expected to|is scheduled to|is set to|is|is due to)\s+(?:arrive|reach you|be delivered|be dispatched|be issued|be processed|be credited|arriving)|(?:your|the)\s+refund\s+(?:will|should)\s+(?:arrive|be credited|be returned))\b/i,
    code: 'UNSUPPORTED_FUTURE_COMMITMENT',
    reason: 'A future operational assurance requires an approved active commitment; any stated date must match its due date in the recorded timezone.',
  },
]

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
}

function splitSentences(value: string): string[] {
  return value.split(/(?<=[.!?])\s+|[\r\n]+/).map((item) => item.trim()).filter(Boolean)
}

function isExplicitlyNegated(sentence: string, matchIndex: number, matchLength: number): boolean {
  // Negation is scoped to the current clause. A previous phrase such as
  // 'No issue,' must not negate a later affirmative refund/delivery claim.
  const before = sentence.slice(Math.max(0, matchIndex - 100), matchIndex)
    .split(/[,;:—]/).at(-1)
    ?.replace(/\bnot\s+only\b/gi, '').replace(/\bnot\s+just\b/gi, '') ?? ''
  const after = sentence.slice(matchIndex + matchLength, matchIndex + matchLength + 64)
  return /\b(?:not|never|no|cannot|can\x27t|unable to|hasn\x27t|haven\x27t|isn\x27t|wasn\x27t|not yet|no longer)\b[^.!?]*$/i.test(before)
    || /^\s*(?:not|never|cannot|can\x27t|has not|have not|is not|was not|isn\x27t|wasn\x27t)\b/i.test(after)
}

function parseMentionedDates(text: string): string[] {
  const result = new Set<string>()
  const iso = /\b(20\d{2})-(0[1-9]|1[0-2])-([0-2]\d|3[01])\b/g
  for (const match of text.matchAll(iso)) {
    const date = `${match[1]}-${match[2]}-${match[3]}`
    if (isCalendarDate(date)) result.add(date)
  }

  const written = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(20\d{2})\b/gi
  for (const match of text.matchAll(written)) {
    const dayPart = match[1]
    const monthPart = match[2]
    const yearPart = match[3]
    if (!dayPart || !monthPart || !yearPart) continue
    const month = MONTHS[monthPart.toLowerCase()]
    if (!month) continue
    const date = `${yearPart}-${String(month).padStart(2, '0')}-${String(Number(dayPart)).padStart(2, '0')}`
    if (isCalendarDate(date)) result.add(date)
  }

  const monthFirst = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+(20\d{2})\b/gi
  for (const match of text.matchAll(monthFirst)) {
    const monthPart = match[1]
    const dayPart = match[2]
    const yearPart = match[3]
    if (!monthPart || !dayPart || !yearPart) continue
    const month = MONTHS[monthPart.toLowerCase()]
    if (!month) continue
    const date = `${yearPart}-${String(month).padStart(2, '0')}-${String(Number(dayPart)).padStart(2, '0')}`
    if (isCalendarDate(date)) result.add(date)
  }

  // Numeric dates are accepted only when day/month order is unambiguous.
  // When both first components are <= 12, the locale order cannot be inferred.
  const numeric = /\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/g
  for (const match of text.matchAll(numeric)) {
    const first = Number(match[1]); const second = Number(match[2]); const year = match[3]
    if (!year) continue
    let month = 0; let day = 0
    if (first > 12 && second >= 1 && second <= 12) { day = first; month = second }
    else if (second > 12 && first >= 1 && first <= 12) { month = first; day = second }
    if (!month || !day) continue
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    if (isCalendarDate(date)) result.add(date)
  }
  return [...result]
}

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day
}

function dateInTimezone(value: string, timezone: string): string | null {
  // Commitments must carry an explicit UTC marker or numeric offset.
  // Date-only and host-local timestamps are ambiguous across deployments.
  if (!isValidIsoInstant(value)) return null
  const instant = new Date(value)
  if (!Number.isFinite(instant.getTime())) return null
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant)
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
    const date = `${part('year')}-${part('month')}-${part('day')}`
    return isCalendarDate(date) ? date : null
  } catch {
    return null
  }
}

const GROUNDING_STOP_WORDS = new Set([
  'the', 'and', 'for', 'will', 'you', 'your', 'with', 'from', 'after', 'before', 'this', 'that', 'our',
  'are', 'was', 'were', 'has', 'have', 'had', 'been', 'its', 'their', 'they', 'them', 'into', 'onto',
  'per', 'via', 'who', 'what', 'when', 'where', 'which', 'while', 'still', 'only', 'also', 'just',
  'referenced', 'source', 'supports', 'assertion', 'record', 'records', 'verified', 'reviewed',
])

function groundingAnchors(value: string): Set<string> {
  const raw = value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []
  const result = new Set<string>()
  for (const token of raw) {
    if (GROUNDING_STOP_WORDS.has(token)) continue
    if (token.startsWith('deliver') || token.startsWith('arriv') || token.startsWith('receiv')) result.add('delivery_outcome')
    else if (token.startsWith('refund') || token.startsWith('reverse') || token.startsWith('credit')) result.add('refund_outcome')
    else if (token.startsWith('resolv') || token.startsWith('fix') || token.startsWith('close') || token.startsWith('sort') || token.startsWith('handl')) result.add('resolution_outcome')
    else if (token.startsWith('process')) result.add('process')
    else if (token.startsWith('ship')) result.add('ship')
    else result.add(token)
  }
  return result
}

function sharesGroundingAnchor(left: string, right: string): boolean {
  const leftTerms = groundingAnchors(left)
  const rightTerms = groundingAnchors(right)
  for (const term of leftTerms) if (rightTerms.has(term)) return true
  return false
}

function hasUnresolvedRelativeDate(sentence: string): boolean {
  return /\b(?:today|tomorrow|tonight|yesterday|this\s+(?:morning|afternoon|evening|week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|next\s+(?:week|month|business\s+day|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:early|later|end of)\s+next\s+week|this\s+coming\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|coming\s+(?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:by|on)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|by\s+(?:eod|end of day|close of business|cob|end of week)|within\s+\d+\s+(?:business\s+)?(?:hours?|days?|weeks?)|in\s+(?:a\s+few|a\s+couple(?:\s+of)?|\d+)\s+(?:business\s+)?(?:hours?|days?|weeks?)|in\s+(?:a|one|two|three|four|five|six|seven)\s+(?:business\s+)?(?:hours?|days?|weeks?))\b/i.test(sentence)
}

function hasAmbiguousNumericDate(sentence: string, mentionedDates: string[]): boolean {
  const matches = sentence.match(/\b\d{1,2}[/-]\d{1,2}[/-]20\d{2}\b/g) ?? []
  if (matches.length === 0) return false
  const parsed = new Set(mentionedDates)
  return matches.some((value) => {
    const dates = parseMentionedDates(value)
    return dates.length !== 1 || !parsed.has(dates[0] ?? '')
  })
}

function hasSupportingClaim(
  capability: GroundingCapability,
  sentence: string,
  claims: GroundingClaim[],
  sources: GroundingSource[],
  mentionedDates: string[],
): boolean {
  const byId = new Map(sources.map((source) => [source.id, source]))
  return claims.some((claim) => {
    if (claim.kind !== 'verified_fact' || !Array.isArray(claim.source_ids)) return false
    return claim.source_ids.some((sourceId) => {
      const source = byId.get(sourceId)
      if (!source || source.capability !== capability) return false
      if (!sharesGroundingAnchor(sentence, claim.text)) return false
      if (capability === 'commitment') {
        if (!source.approved || !source.dueAt || !source.timezone) return false
        // Relative date language cannot be reconciled without an explicit clock/reference
        // date in this guard. Require the agent/model to use the approved calendar date.
        if (hasUnresolvedRelativeDate(sentence) || hasAmbiguousNumericDate(sentence, mentionedDates)) return false
        const deadlineDate = dateInTimezone(source.dueAt, source.timezone)
        const related = sharesGroundingAnchor(sentence, source.summary ?? '')
        return Boolean(deadlineDate && related && (mentionedDates.length === 0 || mentionedDates.every((date) => date === deadlineDate)))
      }
      return source.verified && sharesGroundingAnchor(sentence, source.summary ?? '')
    })
  })
}

/**
 * Conservative deterministic guard for high-impact language in an AI draft.
 * It is intentionally not an NLP truth detector: it blocks recognised assertions
 * unless the model cites a source of the required evidence class.
 */
export function inspectResponseGrounding(
  reply: string,
  claims: GroundingClaim[],
  sources: GroundingSource[],
): GroundingReport {
  const findings: GroundingFinding[] = []
  let checkedClaims = 0

  for (const sentence of splitSentences(reply)) {
    for (const detector of DETECTORS) {
      const match = detector.pattern.exec(sentence)
      if (!match || isExplicitlyNegated(sentence, match.index, match[0].length)) continue
      checkedClaims += 1
      const dates = detector.capability === 'commitment' ? parseMentionedDates(sentence) : []
      if (!hasSupportingClaim(detector.capability, sentence, claims, sources, dates)) {
        findings.push({
          code: detector.code,
          capability: detector.capability,
          excerpt: sentence.slice(0, 180),
          reason: detector.reason,
        })
      }
    }
  }

  return { ok: findings.length === 0, findings, checkedClaims }
}
