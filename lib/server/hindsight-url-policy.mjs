/**
 * Read only the environment-backed policy inputs used by every Hindsight client.
 * This keeps demo and tenant egress allowlists identical.
 */
export function getHindsightUrlPolicyOptions(environment = process.env) {
  return {
    allowedHosts: typeof environment?.HINDSIGHT_ALLOWED_HOSTS === 'string'
      ? environment.HINDSIGHT_ALLOWED_HOSTS
      : '',
    production: environment?.NODE_ENV === 'production',
  }
}

/**
 * Dependency-free URL policy for outbound Hindsight requests.
 * Exact host matching is deliberate: suffix/prefix checks can admit attacker domains.
 */
export function isAllowedHindsightBaseUrl(value, options = {}) {
  if (typeof value !== 'string' || value.length > 2_048) return false

  let parsed
  try {
    parsed = new URL(value.trim())
  } catch {
    return false
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) return false
  if (!parsed.hostname || (parsed.pathname !== '/' && parsed.pathname !== '')) return false

  const hostname = parsed.hostname.toLowerCase()
  const allowedHosts = String(options.allowedHosts ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)

  if (parsed.protocol === 'https:') {
    if (parsed.port && parsed.port !== '443') return false
    return hostname === 'api.hindsight.ai' || allowedHosts.includes(hostname)
  }

  const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
  return options.production !== true
    && parsed.protocol === 'http:'
    && loopbackHosts.has(hostname)
}
