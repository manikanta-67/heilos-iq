import { domainToASCII } from 'node:url'

/** Strict parsers for untrusted JSON fields used by authenticated API routes. */
export function parseOptionalEmail(value) {
  if (value === undefined || value === null || value === '') return { valid: true, value: null }
  if (typeof value !== 'string') return { valid: false, value: null }

  const normalized = value.trim().toLowerCase()
  if (!normalized || normalized.length > 320) return { valid: false, value: null }
  const separator = normalized.indexOf('@')
  if (separator < 1 || separator !== normalized.lastIndexOf('@')) return { valid: false, value: null }

  const local = normalized.slice(0, separator)
  const domain = domainToASCII(normalized.slice(separator + 1))
  if (!domain || local.length > 64 || domain.length > 253) return { valid: false, value: null }

  // Accept conventional dot-atom email addresses and DNS hostnames. This is a
  // syntax check only; it does not prove that the mailbox exists or can receive mail.
  const localPart = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/
  const labels = domain.split('.')
  const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
  if (!localPart.test(local) || labels.length < 2 || labels.some((label) => !label || label.length > 63 || !domainLabel.test(label))) {
    return { valid: false, value: null }
  }
  return { valid: true, value: `${local}@${domain}` }
}

export function parseOptionalPhone(value) {
  if (value === undefined || value === null || value === '') return { valid: true, value: null }
  if (typeof value !== 'string') return { valid: false, value: null }
  const normalized = value.trim()
  const digitCount = (normalized.match(/[0-9]/g) ?? []).length
  if (!normalized || normalized.length > 48 || digitCount < 5 || digitCount > 20 || !/^\+?[0-9][0-9\s().-]*$/.test(normalized)) {
    return { valid: false, value: null }
  }
  return { valid: true, value: normalized }
}

export function parseEnumField(value, allowedValues, defaultValue) {
  const candidate = value === undefined ? defaultValue : value
  if (typeof candidate !== 'string' || !allowedValues.includes(candidate)) {
    return { valid: false, value: null }
  }
  return { valid: true, value: candidate }
}

export function parseTimezoneField(value) {
  if (value === undefined) return { valid: true, value: 'UTC' }
  if (typeof value !== 'string') return { valid: false, value: null }
  const normalized = value.trim()
  if (!normalized || normalized.length > 80) return { valid: false, value: null }
  // The database RPC checks the canonical IANA timezone name against
  // pg_timezone_names; this parser only rejects malformed JSON and bounds.
  return { valid: true, value: normalized }
}
