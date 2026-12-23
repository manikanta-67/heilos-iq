#!/usr/bin/env node
'use strict'

const { spawnSync } = require('node:child_process')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const node = process.execPath
const checks = [
  ['Application configuration', node, ['scripts/verify-config.cjs']],
  ['Backend and live-schema contract', node, ['scripts/verify-backend-contract.cjs']],
  ['Static firewall controls', node, ['scripts/verify-firewall.cjs']],
  ['Source syntax and imports', node, ['scripts/verify-source.cjs']],
  ['Interactive controls', node, ['scripts/verify-interactions.cjs']],
  ['Public asset references', node, ['scripts/verify-assets.cjs']],
  ['Accessibility source checks', node, ['scripts/verify-accessibility.cjs']],
  ['CSS syntax', node, ['scripts/verify-css-syntax.cjs']],
  ['CSS custom-property audit', node, ['scripts/verify-css.cjs']],
  ['Health endpoint contract', node, ['scripts/test-health-route-contract.cjs']],
  ['Business/domain regression', node, ['scripts/test-demo-metrics.cjs']],
  ['Upstream response bounds', node, ['scripts/test-upstream-response-bounds.cjs']],
  ['Gemini provider contract', node, ['scripts/test-gemini-provider.cjs']],
  ['Security policy behavior', node, ['scripts/test-security-policies.cjs']],
  ['API input validation', node, ['scripts/test-api-validation.cjs']],
  ['Idempotency and worker retry policy', node, ['scripts/test-idempotency-worker-policy.cjs']],
  ['Hindsight content safety', node, ['scripts/test-hindsight-content.cjs']],
  ['Hindsight recall-result classification', node, ['scripts/test-hindsight-recall-results.cjs']],
  ['Optional Hindsight recall and fallback policy', node, ['scripts/test-hindsight-recall-policy.cjs']],
  ['Opt-in Hindsight worker scheduler', node, ['scripts/test-hindsight-scheduler.cjs']],
  ['Strict domain TypeScript', 'tsc', ['--noEmit', '--incremental', 'false', '-p', 'tsconfig.domain.json']],
]

for (const [label, command, args] of checks) {
  process.stdout.write(`\n===== ${label} =====\n`)
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    windowsHide: true,
  })
  if (result.error) {
    console.error(`${label} could not start: ${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error(`${label} FAILED with exit code ${result.status ?? 'unknown'}`)
    process.exit(result.status || 1)
  }
}

console.log(`\nLOCAL RELEASE CHECKS PASSED: ${checks.length} checks. This does not include a Next.js production build, Playwright E2E, live Supabase migration, live Hindsight round-trip, or external WAF/penetration testing.`)
