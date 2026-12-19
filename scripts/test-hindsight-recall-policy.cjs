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
assert.match(route, /getTenantMemoryRecallMode/)
assert.match(route, /memoryRecallStatus/)
assert.match(route, /verified_hindsight_memories: verifiedMemories/)
assert.doesNotMatch(route, /getDemoAssistantReply/)

console.log('Hindsight optional-recall tests passed: feature disabled, missing credential, configured mode, safe error logging, current-case-only fallback, and no demo substitution.')
