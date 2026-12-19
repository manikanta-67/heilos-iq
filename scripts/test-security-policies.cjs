#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function main() {
  const root = path.resolve(__dirname, '..')
  const hindsight = await import(pathToFileURL(path.join(root, 'lib/server/hindsight-url-policy.mjs')))
  const clientIp = await import(pathToFileURL(path.join(root, 'lib/server/client-ip-policy.mjs')))
  const hindsightConfig = await import(pathToFileURL(path.join(root, 'lib/server/hindsight-config-policy.mjs')))
  const csp = await import(pathToFileURL(path.join(root, 'lib/security-policy.mjs')))

  const allowedUrl = hindsight.isAllowedHindsightBaseUrl
  assert.equal(allowedUrl('https://api.hindsight.ai'), true, 'official HTTPS API host is allowed')
  assert.equal(allowedUrl('https://api.hindsight.ai/'), true, 'official HTTPS API host with root slash is allowed')
  assert.equal(allowedUrl('https://memory.internal.example', { allowedHosts: 'memory.internal.example' }), true, 'exact configured private host is allowed')
  assert.equal(allowedUrl('https://memory.internal.example.attacker.test', { allowedHosts: 'memory.internal.example' }), false, 'host suffix attack is rejected')
  assert.equal(allowedUrl('https://notapi.hindsight.ai'), false, 'lookalike subdomain is rejected')
  assert.equal(allowedUrl('https://api.hindsight.ai.evil.test'), false, 'lookalike suffix domain is rejected')
  assert.equal(allowedUrl('https://user:pass@api.hindsight.ai'), false, 'URL credentials are rejected')
  assert.equal(allowedUrl('https://api.hindsight.ai/private'), false, 'unexpected base path is rejected')
  assert.equal(allowedUrl('https://api.hindsight.ai?target=localhost'), false, 'query parameters are rejected')
  assert.equal(allowedUrl('https://api.hindsight.ai#fragment'), false, 'fragments are rejected')
  assert.equal(allowedUrl('https://api.hindsight.ai:8443'), false, 'non-standard HTTPS port is rejected')
  assert.equal(allowedUrl('http://127.0.0.1:8000', { production: false }), true, 'local HTTP development endpoint is allowed')
  assert.equal(allowedUrl('http://localhost:8000', { production: true }), false, 'local HTTP is rejected in production')
  assert.equal(allowedUrl('http://169.254.169.254', { production: false }), false, 'cloud metadata endpoint is rejected')
  assert.equal(allowedUrl('not-a-url'), false, 'malformed URL is rejected')
  assert.equal(allowedUrl('https://api.hindsight.ai'.padEnd(2050, 'x')), false, 'oversized URL configuration is rejected')
  const envPolicy = hindsight.getHindsightUrlPolicyOptions({ HINDSIGHT_ALLOWED_HOSTS: 'memory.internal.example, backup.internal.example ', NODE_ENV: 'production' })
  assert.equal(envPolicy.allowedHosts, 'memory.internal.example, backup.internal.example ', 'custom host allowlist is read from the environment')
  assert.equal(envPolicy.production, true, 'production restrictions are derived from NODE_ENV')
  assert.equal(allowedUrl('https://memory.internal.example', envPolicy), true, 'configured private host is accepted in production')
  assert.equal(allowedUrl('https://backup.internal.example', envPolicy), true, 'each exact comma-separated private host is accepted')
  assert.equal(allowedUrl('http://localhost:8000', hindsight.getHindsightUrlPolicyOptions({ NODE_ENV: 'production' })), false, 'environment-derived production policy blocks loopback HTTP')
  assert.equal(allowedUrl('https://memory.internal.example', hindsight.getHindsightUrlPolicyOptions({ NODE_ENV: 'production' })), false, 'unlisted private hosts are rejected')
  assert.equal(hindsightConfig.hasStrongHindsightOperatorToken('short-token'), false, 'short operator tokens are rejected')
  assert.equal(hindsightConfig.hasStrongHindsightOperatorToken('x'.repeat(31)), false, '31-byte operator tokens are rejected')
  assert.equal(hindsightConfig.hasStrongHindsightOperatorToken('x'.repeat(32)), true, '32-byte operator tokens are accepted')
  assert.equal(hindsightConfig.hasStrongHindsightOperatorToken('é'.repeat(16)), true, 'operator token strength is measured in UTF-8 bytes')
  assert.equal(hindsightConfig.hasStrongHindsightOperatorToken(123), false, 'non-string operator tokens are rejected')

  const trustedIp = clientIp.trustedCloudflareClientIp
  assert.equal(trustedIp('203.0.113.10', false), null, 'edge IP headers are ignored unless explicitly trusted')
  assert.equal(trustedIp('203.0.113.10', true), '203.0.113.10', 'valid IPv4 is accepted behind a trusted edge')
  assert.equal(trustedIp('2001:db8::10', true), '2001:db8::10', 'valid IPv6 is accepted behind a trusted edge')
  assert.equal(trustedIp('203.0.113.10, 198.51.100.2', true), null, 'forwarded address lists are rejected')
  assert.equal(trustedIp('203.0.113.10:443', true), null, 'address plus port is rejected')
  assert.equal(trustedIp('not-an-ip', true), null, 'malformed address is rejected')
  assert.equal(trustedIp(' 203.0.113.10 ', true), '203.0.113.10', 'surrounding whitespace is trimmed before IP validation')

  const nonce = 'a'.repeat(32)
  const productionCsp = csp.buildContentSecurityPolicy(nonce, false)
  const developmentCsp = csp.buildContentSecurityPolicy(nonce, true)
  assert.match(productionCsp, new RegExp(`nonce-${nonce}`), 'production CSP binds inline scripts to the request nonce')
  assert.match(productionCsp, /object-src 'none'/, 'production CSP blocks plugins/objects')
  assert.match(productionCsp, /frame-ancestors 'none'/, 'production CSP prevents framing')
  assert.match(productionCsp, /upgrade-insecure-requests/, 'production CSP upgrades insecure subresources')
  assert.doesNotMatch(productionCsp, /unsafe-eval/, 'production CSP never enables unsafe-eval')
  assert.match(developmentCsp, /unsafe-eval/, 'development CSP allows framework development tooling')
  assert.throws(() => csp.buildContentSecurityPolicy('short', false), /nonce/, 'weak CSP nonce is rejected')

  console.log('Security policy tests passed: 22 Hindsight URL/allowlist cases, 5 operator-token cases, 7 trusted client-IP cases and 7 CSP cases.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
