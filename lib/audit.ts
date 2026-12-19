/**
 * Browser-local activity ledger for the HEILOS IQ frontend demonstration.
 *
 * This is a usability/audit-preview feature, not a tamper-proof production audit
 * trail. Production audit events must be written and signed by an authenticated
 * server-side service.
 */
export type AuditEntity = 'Customer' | 'Case' | 'Commitment' | 'Workspace'
export type AuditSeverity = 'info' | 'attention' | 'success'

export type AuditEvent = {
  id: string
  at: string
  actor: string
  action: string
  entityType: AuditEntity
  entityId: string
  summary: string
  severity: AuditSeverity
}

export const seededAuditEvents: AuditEvent[] = [
  {
    id: 'DEMO-AUD-001',
    at: '2026-12-18T10:42:00+05:30',
    actor: 'Nina Patel',
    action: 'Case updated',
    entityType: 'Case',
    entityId: 'RI-2048',
    summary: 'Replacement shipment confirmation moved into the evidence review queue.',
    severity: 'attention',
  },
  {
    id: 'DEMO-AUD-002',
    at: '2026-12-18T09:18:00+05:30',
    actor: 'Alex Rivera',
    action: 'Evidence added',
    entityType: 'Case',
    entityId: 'RI-2039',
    summary: 'Inspection report reference attached to the Northstar Supply case.',
    severity: 'success',
  },
  {
    id: 'DEMO-AUD-003',
    at: '2026-12-17T16:06:00+05:30',
    actor: 'Jamie Kim',
    action: 'Commitment reviewed',
    entityType: 'Commitment',
    entityId: 'Send revised delivery window',
    summary: 'Delivery-window commitment retained with its current owner and deadline.',
    severity: 'info',
  },
  {
    id: 'DEMO-AUD-004',
    at: '2026-12-17T14:14:00+05:30',
    actor: 'Sam Okafor',
    action: 'Contradiction detected',
    entityType: 'Case',
    entityId: 'RI-1998',
    summary: 'Warranty wording differs between the case note and policy revision 4.2.',
    severity: 'attention',
  },
]

const MAX_AUDIT_EVENTS = 500

export function resolveAuditActor(settingsJson: string | null, fallback = 'Workspace user'): string {
  if (!settingsJson) return fallback
  try {
    const parsed: unknown = JSON.parse(settingsJson)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback
    const profile = (parsed as Record<string, unknown>).profile
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return fallback
    const displayName = (profile as Record<string, unknown>).displayName
    if (typeof displayName !== 'string') return fallback
    const normalized = displayName.trim().replace(/\s+/g, ' ').slice(0, 80)
    return normalized || fallback
  } catch {
    return fallback
  }
}

export function createAuditEvent(
  input: Omit<AuditEvent, 'id' | 'at'>,
  at = new Date(),
): AuditEvent {
  const timestamp = at.toISOString()
  const randomPart = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10)
  return {
    ...input,
    id: `LOCAL-${Date.parse(timestamp).toString(36)}-${randomPart}`,
    at: timestamp,
  }
}

export function appendAuditEvent(events: AuditEvent[], event: AuditEvent): AuditEvent[] {
  return [event, ...events.filter((item) => item.id !== event.id)].slice(0, MAX_AUDIT_EVENTS)
}

export function isAuditEvent(value: unknown): value is AuditEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  const entities: AuditEntity[] = ['Customer', 'Case', 'Commitment', 'Workspace']
  const severities: AuditSeverity[] = ['info', 'attention', 'success']
  return typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 120
    && typeof item.at === 'string' && item.at.length <= 64 && Number.isFinite(Date.parse(item.at))
    && typeof item.actor === 'string' && item.actor.length > 0 && item.actor.length <= 120
    && typeof item.action === 'string' && item.action.length > 0 && item.action.length <= 100
    && typeof item.entityType === 'string' && entities.includes(item.entityType as AuditEntity)
    && typeof item.entityId === 'string' && item.entityId.length <= 240
    && typeof item.summary === 'string' && item.summary.length <= 1_000
    && typeof item.severity === 'string' && severities.includes(item.severity as AuditSeverity)
}

export function formatAuditTimestamp(value: string, timeZone?: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Unknown time'
  try {
    return new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).format(date)
  } catch {
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  }
}

export function getAuditRelativeTime(value: string, now = Date.now()): string {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return 'Time unavailable'
  const difference = Math.max(0, now - timestamp)
  const minutes = Math.floor(difference / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`
  return formatAuditTimestamp(value)
}
