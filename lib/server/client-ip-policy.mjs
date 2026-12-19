import { isIP } from 'node:net'

/** Return an IP only when the deployment trusts Cloudflare as the sole origin path. */
export function trustedCloudflareClientIp(value, enabled) {
  if (enabled !== true || typeof value !== 'string') return null
  const address = value.trim()
  if (!address || address.length > 64 || /[,\s]/.test(address) || isIP(address) === 0) return null
  return address
}
