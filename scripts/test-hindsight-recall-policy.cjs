#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const policy = require(path.join(root, 'lib/server/hindsight-recall-policy.mjs'))

assert.equal(policy.getTenantMemoryRecallMode('false', 'secret'), 'disabled')
assert.equal(policy.getTenantMemoryRecallMode(undefined, 'secret'), 'disabled')
assert.equal(policy.getTenantMemoryRecallMode('true', undefined), 'not_configured')
assert.equal(policy.getTenantMemoryRecallMode('true', '   '), 'not_configured')
assert.equal(policy.getTenantMemoryRecallMode('true', 'configured'), 'ready')
assert.equal(policy.getSafeHindsightRecallErrorCode(new Error('HINDSIGHT_PROVIDER_FAILURE')), 'HINDSIGHT_PROVIDER_FAILURE')
assert.equal(policy.getSafeHindsightRecallErrorCode(new Error('HINDSIGHT_CUSTOMER_BANK_SCOPE_MISMATCH')), 'HINDSIGHT_CUSTOMER_BANK_SCOPE_MISMATCH')
assert.equal(policy.getSafeHindsightRecallErrorCode(new Error('provider returned private details')), 'HINDSIGHT_RECALL_UNAVAILABLE')
assert.equal(policy.getSafeHindsightRecallErrorCode('GEMINI_API_KEY=do-not-log'), 'HINDSIGHT_RECALL_UNAVAILABLE')

const route = fs.readFileSync(path.join(root, 'app/api/assistant/chat/route.ts'), 'utf8')
const hindsightTenant = fs.readFileSync(path.join(root, 'lib/server/hindsight-tenant.ts'), 'utf8')
assert.match(route, /getTenantMemoryRecallMode/)
assert.match(route, /memoryRecallStatus/)
assert.match(hindsightTenant, /createAsyncTtlCache<string>\(\{ ttlMs: 90_000, maxEntries: 256 \}\)/, 'verified customer bank metadata is cached with a bounded TTL')
assert.match(hindsightTenant, /AbortSignal\.timeout\(timeoutMs\)/, 'tenant Hindsight calls have bounded timeouts')
assert.match(route, /verified_hindsight_memories: verifiedMemories/)
assert.match(route, /Promise\.all\(\[/, 'current case reads and optional Hindsight recall run concurrently')
assert.match(route, /timeoutMs: 5_000/, 'assistant memory recall has a short deadline and fails open to current-case evidence')
assert.doesNotMatch(route, /getDemoAssistantReply/)

console.log('Hindsight optional-recall tests passed: feature disabled, missing credential, configured mode, safe error logging, current-case-only fallback, and no demo substitution.')
