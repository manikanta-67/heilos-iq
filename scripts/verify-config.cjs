#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8')
const pkg = JSON.parse(read('package.json'))
const tsconfig = JSON.parse(read('tsconfig.json'))
const errors = []

const required = [
  'app/page.tsx', 'app/layout.tsx', 'app/globals.css',
  'components/recall-dashboard.tsx', 'components/recall-workspaces.tsx',
  'components/demo-data-provider.tsx', 'components/cloud-workspace-panel.tsx', 'components/recall-assistant.tsx',
  'app/api/health/route.ts', 'app/api/assistant/chat/route.ts', 'lib/server/gemini-generate-content.ts', 'scripts/test-gemini-live.mjs', 'scripts/test-gemini-provider.cjs',
  'components/hindsight-memory-workspace.tsx', 'lib/demo-data.ts',
  'lib/metrics.ts', 'lib/workspace-import.ts', 'proxy.ts',
  'lib/security-policy.mjs', 'lib/server/hindsight-url-policy.mjs', 'lib/server/hindsight-url-policy.d.mts', 'lib/server/client-ip-policy.mjs', 'lib/server/client-ip-policy.d.mts', 'scripts/test-security-policies.cjs', 'e2e/app.spec.ts', 'scripts/test-health-route-contract.cjs', 'scripts/verify-interactions.cjs', 'scripts/verify-assets.cjs', 'scripts/verify-accessibility.cjs',
  'docs/FRONTEND-API-CONTRACT.md', 'docs/FRONTEND-ARCHITECTURE.md', 'docs/FRONTEND-JUDGE-READINESS.md',
  'docs/BACKEND-ARCHITECTURE.md', 'docs/HINDSIGHT-INTEGRATION.md', 'docs/DEPLOYMENT.md',
  'neon/migrations/001_heilos_iq_core_schema.sql', 'neon/migrations/002_tenant_rpcs_and_worker_functions.sql', 'neon/migrations/003_tenant_rls_policies.sql', 'neon/migrations/004_least_privilege_preview_repair.sql', 'neon/migrations/README.md', 'NEON-MIGRATION-STATUS.md',
  'supabase/reference-only/empty-project-template/20261219223000_recalliq_cloud_core.sql', 'lib/server/hindsight-tenant.ts',
  'app/api/cloud/status/route.ts', 'app/api/continuity/recall/route.ts', 'app/api/internal/hindsight-worker/route.ts',
  '.env.example', 'scripts/verify-backend-contract.cjs',
  'components/workspaces/shared.tsx', 'components/workspaces/customers-inbox.tsx',
  'components/workspaces/operations.tsx', 'components/workspaces/intelligence.tsx',
  'components/workspaces/settings.tsx', 'styles/foundation.css', 'styles/responsive-refinements.css', 'styles/accessibility-quality.css',
]
for (const file of required) if (!fs.existsSync(path.join(root, file))) errors.push(`required frontend file missing: ${file}`)

const sizeLimits = [
  ['components/recall-workspaces.tsx', 16_000],
  ['components/workspaces/customers-inbox.tsx', 55_000],
  ['components/workspaces/operations.tsx', 55_000],
  ['components/workspaces/intelligence.tsx', 55_000],
  ['components/workspaces/settings.tsx', 25_000],
  ...['foundation', 'shell', 'workspace-ui', 'operations', 'intelligence', 'cloud', 'responsive-refinements', 'accessibility-quality'].map((name) => [`styles/${name}.css`, 36_000]),
]
for (const [file, maximum] of sizeLimits) {
  const fullPath = path.join(root, file)
  if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > maximum) errors.push(`${file} exceeds the modular file-size budget (${maximum} bytes)`)
}

for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
  const match = command.match(/(?:node)\s+(scripts\/[\w.-]+\.(?:cjs|mjs|js))/)
  if (match && !fs.existsSync(path.join(root, match[1]))) errors.push(`script ${name} references missing file ${match[1]}`)
}
if (!pkg.dependencies?.next || !pkg.dependencies?.react || !pkg.dependencies?.['lucide-react']) errors.push('Next.js, React and Lucide dependencies are required')
if (!pkg.devDependencies?.['@playwright/test']) errors.push('Playwright dependency is required for browser scenarios')
if (!pkg.scripts?.['check:frontend']?.includes('pnpm test:e2e')) errors.push('frontend quality script must include browser tests')
if (!pkg.scripts?.['check:frontend']?.includes('pnpm verify:accessibility')) errors.push('frontend quality script must include accessibility and contrast checks')
if (!pkg.scripts?.['check:release']?.includes('pnpm test:security-policies')) errors.push('release suite must include security policy unit tests')
if (!read('README.md').includes(pkg.version)) errors.push('README version must match package.json')
if (!tsconfig.compilerOptions?.strict || !tsconfig.compilerOptions?.noUncheckedIndexedAccess || !tsconfig.compilerOptions?.exactOptionalPropertyTypes) errors.push('strict TypeScript safety options must remain enabled')
if (!read('README.md').includes('server API') || !read('README.md').includes('not certified production-ready')) errors.push('README must document the backend scope and release limitations')
if (!read('docs/FRONTEND-API-CONTRACT.md').includes('/api/continuity/recall')) errors.push('separate backend API contract is incomplete')
if (!read('docs/FRONTEND-QUALITY-REPORT.md').includes('not independently certified at 99/100')) errors.push('quality report must not claim an unverified judge score')
if (!fs.existsSync(path.join(root, 'app/api'))) errors.push('integrated backend API routes are missing')
if (!fs.existsSync(path.join(root, 'lib/server'))) errors.push('server-only backend modules are missing')
if (fs.existsSync(path.join(root, 'benchmarks/fixtures'))) errors.push('large synthetic benchmark fixture must not be packaged in the frontend edition')

const e2e = read('e2e/app.spec.ts')
const scenarios = (e2e.match(/\btest\s*\(/g) ?? []).length
if (scenarios < 43) errors.push(`expected at least 43 authored browser scenarios, found ${scenarios}`)
if (!e2e.includes('HEILOS IQ Workflow Studio')) errors.push('Workflow Studio browser coverage is missing')
for (const scenario of [
  'Contradiction Watch requires a reason and source before closing a conflict',
  'a confirmed contradiction remains open for escalation',
  'clearly labels browser-local demo persistence',
  'Memory Impact Lab suppresses provider memory text without validated synthetic scope',
  'organisation onboarding reuses its idempotency key after an ambiguous retry',
  'command palette supports keyboard selection, announces its instructions and restores trigger focus',
  'all 15 navigation destinations mount their intended workspace and expose current-page state',
  'mobile navigation remains operable at 320 CSS pixels without horizontal page overflow',
  'mobile navigation traps focus, closes on Escape and returns focus to its trigger',
  'dashboard deadline metrics advance when a commitment crosses its due time',
  'skip link moves keyboard focus to the main content landmark',
]) if (!e2e.includes(scenario)) errors.push(`browser scenario missing: ${scenario}`)

for (const file of ['next.config.mjs', 'postcss.config.mjs', 'public/theme-init.js', 'lib/security-policy.mjs']) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], { encoding: 'utf8' })
  if (result.status !== 0) errors.push(`${file}: ${result.stderr || result.stdout}`)
}

if (errors.length) {
  console.error(`Frontend configuration check failed (${errors.length}):`)
  errors.forEach((error) => console.error(`- ${error}`))
  process.exit(1)
}
console.log(`Application configuration check passed: ${required.length} required files, modular size budgets, strict TS config, ${scenarios} browser scenarios and integrated API/backend presence.`)
