#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const workflow = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/hindsight-worker.yml'), 'utf8')

assert.match(workflow, /schedule:\s*\n\s*- cron: ['"]\*\/5 \* \* \* \*['"]/, 'worker schedule runs every five minutes')
assert.match(workflow, /workflow_dispatch:/, 'manual dispatch is available')
assert.match(workflow, /if: \$\{\{ vars\.RECALLIQ_HINDSIGHT_WORKER_ENABLED == 'true' \}\}/, 'schedule is explicitly opt-in')
assert.match(workflow, /RECALLIQ_BASE_URL:\s*\$\{\{ vars\.RECALLIQ_BASE_URL \}\}/, 'deployment URL is a repository variable')
assert.match(workflow, /MEMORY_WORKER_TOKEN:\s*\$\{\{ secrets\.MEMORY_WORKER_TOKEN \}\}/, 'worker token is a repository secret')
assert.match(workflow, /url\.protocol !== 'https:'/ , 'only HTTPS deployment origins are accepted')
assert.match(workflow, /Buffer\.byteLength\(token, 'utf8'\) < 32/, 'worker token must be at least 32 bytes')
assert.match(workflow, /\/api\/internal\/hindsight-worker/, 'workflow targets the protected worker endpoint')
assert.doesNotMatch(workflow, /echo\s+\$\{?MEMORY_WORKER_TOKEN/, 'worker token is never echoed')
assert.doesNotMatch(workflow, /set\s+-x/, 'shell tracing is not enabled around the private token')

console.log('Hindsight scheduler tests passed: five-minute cadence, manual dispatch, explicit opt-in, HTTPS origin, private 32-byte secret and no token echo.')
