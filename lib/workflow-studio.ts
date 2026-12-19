import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { getCommitmentDueTimestamp, getCommitmentTiming } from '@/lib/commitment-logic'
import { getRecordProofLevel, isActiveConflictRecord, isNeedsReviewRecord, isResolvedStatus } from '@/lib/metrics'

export type WorkflowTrigger =
  | 'commitment-overdue'
  | 'commitment-due-within'
  | 'case-contradiction'
  | 'case-evidence-gap'
  | 'customer-at-risk'

export type WorkflowAction =
  | 'prepare-owner-update'
  | 'request-evidence-review'
  | 'prepare-escalation'
  | 'prepare-customer-check-in'

export type WorkflowPriority = 'critical' | 'high' | 'medium' | 'low'

export type WorkflowRule = {
  id: string
  name: string
  description: string
  trigger: WorkflowTrigger
  action: WorkflowAction
  priority: WorkflowPriority
  enabled: boolean
  /** Applies only to the due-within trigger; clamped to 1–168 hours. */
  windowHours: number
  createdAt: string
  updatedAt: string
}

export type WorkflowContext = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
  now?: number | Date
}

export type WorkflowMatch = {
  id: string
  ruleId: string
  ruleName: string
  priority: WorkflowPriority
  entityType: 'commitment' | 'case' | 'customer'
  entityId: string
  entityLabel: string
  customer: string
  owner: string
  explanation: string
  recommendedAction: string
  previewOnly: true
}

export type WorkflowSimulation = {
  simulatedAt: string
  enabledRules: number
  evaluatedRecords: number
  matches: WorkflowMatch[]
  byPriority: Record<WorkflowPriority, number>
  byTrigger: Record<WorkflowTrigger, number>
}

const TRIGGERS: readonly WorkflowTrigger[] = [
  'commitment-overdue',
  'commitment-due-within',
  'case-contradiction',
  'case-evidence-gap',
  'customer-at-risk',
]
const ACTIONS: readonly WorkflowAction[] = [
  'prepare-owner-update',
  'request-evidence-review',
  'prepare-escalation',
  'prepare-customer-check-in',
]
const PRIORITIES: readonly WorkflowPriority[] = ['critical', 'high', 'medium', 'low']
const MAX_RULES = 50
const MAX_TEXT = 240

const actionLabels: Record<WorkflowAction, string> = {
  'prepare-owner-update': 'Prepare an owner update',
  'request-evidence-review': 'Request an evidence review',
  'prepare-escalation': 'Prepare an escalation brief',
  'prepare-customer-check-in': 'Prepare a customer check-in',
}

export const defaultWorkflowRules: WorkflowRule[] = [
  {
    id: 'rule-overdue-commitments',
    name: 'Overdue commitment review',
    description: 'Identify commitments whose due date has passed and prepare an accountable owner update.',
    trigger: 'commitment-overdue', action: 'prepare-owner-update', priority: 'critical', enabled: true, windowHours: 24,
    createdAt: '2026-12-18T04:00:00.000Z', updatedAt: '2026-12-18T04:00:00.000Z',
  },
  {
    id: 'rule-due-soon',
    name: 'Upcoming commitment check',
    description: 'Surface commitments due within the next business window before they become overdue.',
    trigger: 'commitment-due-within', action: 'prepare-owner-update', priority: 'high', enabled: true, windowHours: 24,
    createdAt: '2026-12-18T04:10:00.000Z', updatedAt: '2026-12-18T04:10:00.000Z',
  },
  {
    id: 'rule-contradiction',
    name: 'Contradiction triage',
    description: 'Route conflicting statements to a human reviewer before an outcome is accepted.',
    trigger: 'case-contradiction', action: 'prepare-escalation', priority: 'critical', enabled: true, windowHours: 24,
    createdAt: '2026-12-18T04:20:00.000Z', updatedAt: '2026-12-18T04:20:00.000Z',
  },
  {
    id: 'rule-evidence-gap',
    name: 'Resolution evidence check',
    description: 'Find unresolved records with incomplete source evidence or low proof levels.',
    trigger: 'case-evidence-gap', action: 'request-evidence-review', priority: 'high', enabled: true, windowHours: 24,
    createdAt: '2026-12-18T04:30:00.000Z', updatedAt: '2026-12-18T04:30:00.000Z',
  },
  {
    id: 'rule-customer-health',
    name: 'Customer health follow-up',
    description: 'Prepare a check-in for customers explicitly marked Attention, At risk or Review.',
    trigger: 'customer-at-risk', action: 'prepare-customer-check-in', priority: 'medium', enabled: true, windowHours: 24,
    createdAt: '2026-12-18T04:40:00.000Z', updatedAt: '2026-12-18T04:40:00.000Z',
  },
]

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function boundedText(value: unknown, max = MAX_TEXT): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

function isTrigger(value: unknown): value is WorkflowTrigger {
  return typeof value === 'string' && TRIGGERS.includes(value as WorkflowTrigger)
}

function isAction(value: unknown): value is WorkflowAction {
  return typeof value === 'string' && ACTIONS.includes(value as WorkflowAction)
}

function isPriority(value: unknown): value is WorkflowPriority {
  return typeof value === 'string' && PRIORITIES.includes(value as WorkflowPriority)
}

export function isWorkflowRule(value: unknown): value is WorkflowRule {
  if (!isObject(value)) return false
  return boundedText(value.id, 100)
    && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(value.id)
    && boundedText(value.name, 100)
    && boundedText(value.description, 500)
    && isTrigger(value.trigger)
    && isAction(value.action)
    && isPriority(value.priority)
    && typeof value.enabled === 'boolean'
    && Number.isFinite(value.windowHours)
    && Number(value.windowHours) >= 1
    && Number(value.windowHours) <= 168
    && typeof value.createdAt === 'string'
    && Number.isFinite(Date.parse(value.createdAt))
    && typeof value.updatedAt === 'string'
    && Number.isFinite(Date.parse(value.updatedAt))
}

/** Validate imported policies and rebuild them from an explicit field allowlist. */
export function parseWorkflowRules(raw: string | null): WorkflowRule[] | null {
  if (!raw || raw.length > 100_000) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length > MAX_RULES) return null
    const result: WorkflowRule[] = []
    const seen = new Set<string>()
    for (const item of parsed) {
      if (!isWorkflowRule(item)) return null
      const normalizedId = item.id.toLowerCase()
      if (seen.has(normalizedId)) return null
      seen.add(normalizedId)
      result.push({
        id: item.id,
        name: item.name.trim(),
        description: item.description.trim(),
        trigger: item.trigger,
        action: item.action,
        priority: item.priority,
        enabled: item.enabled,
        windowHours: Math.max(1, Math.min(168, Math.round(item.windowHours))),
        createdAt: new Date(item.createdAt).toISOString(),
        updatedAt: new Date(item.updatedAt).toISOString(),
      })
    }
    return result
  } catch {
    return null
  }
}

export function serializeWorkflowRules(rules: WorkflowRule[]): string {
  return JSON.stringify(rules.slice(0, MAX_RULES).map((rule) => ({
    id: rule.id,
    name: rule.name.slice(0, 100),
    description: rule.description.slice(0, 500),
    trigger: rule.trigger,
    action: rule.action,
    priority: rule.priority,
    enabled: rule.enabled,
    windowHours: Math.max(1, Math.min(168, Math.round(rule.windowHours))),
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  })))
}

export function validateNewWorkflowRule(input: {
  name: string
  description: string
  trigger: WorkflowTrigger
  action: WorkflowAction
  priority: WorkflowPriority
  windowHours: number
}): string | null {
  if (!input.name.trim() || input.name.trim().length > 100) return 'Rule name must contain between 1 and 100 characters.'
  if (input.description.length > 500) return 'Description must be 500 characters or fewer.'
  if (!isTrigger(input.trigger)) return 'Choose a supported trigger.'
  if (!isAction(input.action)) return 'Choose a supported action.'
  if (!isPriority(input.priority)) return 'Choose a supported priority.'
  if (!Number.isInteger(input.windowHours) || input.windowHours < 1 || input.windowHours > 168) return 'The due window must be between 1 and 168 hours.'
  return null
}

function isAtRisk(customer: CustomerRecord): boolean {
  return /^(attention|at risk|review)$/i.test(customer.health.trim())
}

function matchesRule(rule: WorkflowRule, context: WorkflowContext, now: number): WorkflowMatch[] {
  const matches: WorkflowMatch[] = []
  const action = actionLabels[rule.action]
  if (rule.trigger === 'commitment-overdue' || rule.trigger === 'commitment-due-within') {
    for (const item of context.commitments) {
      const timing = getCommitmentTiming(item, now)
      const dueAt = getCommitmentDueTimestamp(item)
      const matched = rule.trigger === 'commitment-overdue'
        ? timing === 'overdue'
        : dueAt !== null && dueAt >= now && dueAt <= now + rule.windowHours * 60 * 60 * 1000 && timing !== 'completed' && timing !== 'cancelled' && timing !== 'awaiting-approval'
      if (!matched) continue
      const deltaHours = dueAt === null ? null : Math.round((dueAt - now) / 3_600_000)
      matches.push({
        id: `${rule.id}:${item.customer}:${item.promise}`,
        ruleId: rule.id,
        ruleName: rule.name,
        priority: rule.priority,
        entityType: 'commitment',
        entityId: `${item.customer}::${item.promise}`,
        entityLabel: item.promise,
        customer: item.customer,
        owner: item.owner || 'Unassigned',
        explanation: rule.trigger === 'commitment-overdue'
          ? `The current commitment timing is ${timing}; the deadline has passed.`
          : `The due date falls ${deltaHours ?? 'an unknown number of'} hour(s) from the simulation time, within this rule's ${rule.windowHours}-hour window.`,
        recommendedAction: action,
        previewOnly: true,
      })
    }
  } else if (rule.trigger === 'case-contradiction' || rule.trigger === 'case-evidence-gap') {
    for (const item of context.records) {
      if (isResolvedStatus(item.status)) continue
      const matched = rule.trigger === 'case-contradiction'
        ? isActiveConflictRecord(item)
        : (isNeedsReviewRecord(item) || getRecordProofLevel(item) <= 1)
      if (!matched) continue
      matches.push({
        id: `${rule.id}:${item.id}`,
        ruleId: rule.id,
        ruleName: rule.name,
        priority: rule.priority,
        entityType: 'case',
        entityId: item.id,
        entityLabel: item.title,
        customer: item.customer,
        owner: item.owner || 'Unassigned',
        explanation: rule.trigger === 'case-contradiction'
          ? 'The case is currently marked with a conflict/dispute state; source chronology requires human review.'
          : `The case is at proof level ${getRecordProofLevel(item)} or has an explicit review state. AI or employee claims do not constitute independent confirmation.`,
        recommendedAction: action,
        previewOnly: true,
      })
    }
  } else if (rule.trigger === 'customer-at-risk') {
    for (const item of context.customers) {
      if (!isAtRisk(item)) continue
      matches.push({
        id: `${rule.id}:${item.name}`,
        ruleId: rule.id,
        ruleName: rule.name,
        priority: rule.priority,
        entityType: 'customer',
        entityId: item.name,
        entityLabel: item.name,
        customer: item.name,
        owner: item.owner || 'Unassigned',
        explanation: `The customer profile is marked “${item.health}”. The rule creates a review prompt and does not infer a health diagnosis.`,
        recommendedAction: action,
        previewOnly: true,
      })
    }
  }
  return matches
}

const priorityRank: Record<WorkflowPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 }

/** Evaluate enabled rules against one immutable workspace snapshot; no side effects occur. */
export function simulateWorkflowRules(rules: WorkflowRule[], context: WorkflowContext): WorkflowSimulation {
  const now = context.now instanceof Date ? context.now.getTime() : context.now ?? Date.now()
  const enabled = rules.filter((rule) => rule.enabled && isWorkflowRule(rule))
  const matches = enabled.flatMap((rule) => matchesRule(rule, context, now))
  const deduplicated = Array.from(new Map(matches.map((item) => [item.id, item])).values())
    .sort((left, right) => priorityRank[left.priority] - priorityRank[right.priority]
      || left.customer.localeCompare(right.customer)
      || left.entityLabel.localeCompare(right.entityLabel))
    .slice(0, 1_000)
  const byPriority: Record<WorkflowPriority, number> = { critical: 0, high: 0, medium: 0, low: 0 }
  const byTrigger: Record<WorkflowTrigger, number> = {
    'commitment-overdue': 0,
    'commitment-due-within': 0,
    'case-contradiction': 0,
    'case-evidence-gap': 0,
    'customer-at-risk': 0,
  }
  for (const match of deduplicated) {
    byPriority[match.priority] += 1
    const rule = enabled.find((item) => item.id === match.ruleId)
    if (rule) byTrigger[rule.trigger] += 1
  }
  return {
    simulatedAt: new Date(now).toISOString(),
    enabledRules: enabled.length,
    evaluatedRecords: context.customers.length + context.records.length + context.commitments.length,
    matches: deduplicated,
    byPriority,
    byTrigger,
  }
}
