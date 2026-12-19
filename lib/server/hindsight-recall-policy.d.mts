export type TenantMemoryRecallMode = 'disabled' | 'not_configured' | 'ready'
export function getTenantMemoryRecallMode(enabledValue: string | undefined, apiKey: string | undefined): TenantMemoryRecallMode
export function getSafeHindsightRecallErrorCode(error: unknown): string
