/**
 * Build a nonce-based Content Security Policy for the HEILOS IQ App Router.
 * The nonce is generated from Node's cryptographically secure random source in proxy.ts.
 * @param {string} nonce
 * @param {boolean} isDevelopment
 * @returns {string}
 */
export function buildContentSecurityPolicy(nonce, isDevelopment = false) {
  if (typeof nonce !== 'string' || !/^[A-Za-z0-9+/_-]{22,}={0,2}$/.test(nonce)) {
    throw new TypeError('A cryptographically random base64 nonce is required.')
  }

  const scriptSources = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"]
  if (isDevelopment) scriptSources.push("'unsafe-eval'")

  const connectSources = ["'self'"]
  if (isDevelopment) connectSources.push('ws://localhost:*', 'http://localhost:*')

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "script-src-attr 'none'",
    `style-src 'self' 'nonce-${nonce}'`,
    // The interface uses inline style attributes for data-driven chart dimensions.
    // Script execution remains nonce-only; style attributes cannot execute JavaScript.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "manifest-src 'self'",
  ]

  if (!isDevelopment) directives.push('upgrade-insecure-requests')
  return directives.join('; ')
}
