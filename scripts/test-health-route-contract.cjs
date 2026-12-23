#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const route = fs.readFileSync(path.join(root, 'app/api/health/route.ts'), 'utf8')

assert.match(route, /export const runtime = 'nodejs'/)
assert.match(route, /export const dynamic = 'force-dynamic'/)
assert.match(route, /export async function GET\(\)/)
assert.match(route, /ok:\s*true/)
assert.match(route, /status:\s*'ok'/)
assert.match(route, /service:\s*'heilos-iq'/)
assert.match(route, /timestamp:\s*new Date\(\)\.toISOString\(\)/)
assert.match(route, /'Cache-Control':\s*'no-store'/)
assert.match(route, /Render liveness probe only/)
assert.match(route, /\/api\/cloud\/status/)

// Public liveness must not reveal external-service configuration and must not
// call dependencies whose outage could recycle a healthy Render process.
assert.doesNotMatch(route, /process\.env|NEON_AUTH|DATABASE_URL|SUPABASE_|GEMINI_|HINDSIGHT_/)
assert.doesNotMatch(route, /fetch\(|createSupabase|createClient\(|\.rpc\(/)

console.log('Health endpoint contract passed: dependency-independent liveness, no-store response, and no integration/configuration disclosure.')
