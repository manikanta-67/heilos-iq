export function parseOptionalEmail(value: unknown): { valid: boolean; value: string | null }
export function parseOptionalPhone(value: unknown): { valid: boolean; value: string | null }
export function parseEnumField(value: unknown, allowedValues: readonly string[], defaultValue: string): { valid: boolean; value: string | null }
export function parseTimezoneField(value: unknown): { valid: boolean; value: string | null }
