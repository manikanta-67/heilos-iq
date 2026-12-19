#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function main() {
  const root = path.resolve(__dirname, '..')
  const idempotency = await import(pathToFileURL(path.join(root, 'lib/server/idempotency-key.mjs')))
  const worker = await import(pathToFileURL(path.join(root, 'lib/server/hindsight-worker-policy.mjs')))

  const clientKey = '0123456789abcdef0123456789abcdef'
  const scope = ['actor-1', 'org-1', 'customer-1', 'ticket-1', 'conversation-1']
  const base = idempotency.deriveScopedIdempotencyKey(scope, clientKey)
  assert.match(base, /^[a-f0-9]{64}$/, 'derived idempotency fingerprint is a full SHA-256 digest')
  assert.equal(idempotency.deriveScopedIdempotencyKey(scope, clientKey), base, 'retries in the same resource scope are stable')
  assert.notEqual(idempotency.deriveScopedIdempotencyKey([...scope.slice(0, 3), 'ticket-2', ...scope.slice(4)], clientKey), base, 'different ticket scope cannot collide')
  assert.notEqual(idempotency.deriveScopedIdempotencyKey(['actor-2', ...scope.slice(1)], clientKey), base, 'different actor scope cannot collide')
  assert.notEqual(idempotency.deriveScopedIdempotencyKey(['actor-1', 'org-2', ...scope.slice(2)], clientKey), base, 'different organization scope cannot collide')
  assert.notEqual(idempotency.deriveScopedIdempotencyKey(scope, `${clientKey}-other`), base, 'different client retry key cannot collide')
  assert.throws(() => idempotency.deriveScopedIdempotencyKey([], clientKey), TypeError, 'empty idempotency scope is rejected')
  assert.throws(() => idempotency.deriveScopedIdempotencyKey(['actor', 4], clientKey), TypeError, 'non-string scope fields are rejected')
  assert.throws(() => idempotency.deriveScopedIdempotencyKey(['x'.repeat(257)], clientKey), TypeError, 'oversized scope field is rejected')
  assert.throws(() => idempotency.deriveScopedIdempotencyKey(scope, 'short'), TypeError, 'short client retry key is rejected')
  assert.throws(() => idempotency.deriveScopedIdempotencyKey(scope, 'x'.repeat(129)), TypeError, 'oversized client retry key is rejected')

  const classify = worker.classifyHindsightWorkerFailure
  const terminal = worker.isTerminalHindsightWorkerFailure
  assert.equal(classify(new Error('HINDSIGHT_TENANT_MEMORY_DISABLED')), 'HINDSIGHT_NOT_CONFIGURED', 'disabled integration is classified safely')
  assert.equal(classify(new Error('HINDSIGHT_CUSTOMER_BANK_SCOPE_MISMATCH')), 'TENANT_BANK_SCOPE_MISMATCH', 'actual tenant mismatch is terminally classified')
  assert.equal(classify(new Error('HINDSIGHT_BANK_MAPPING_CONFLICT')), 'TENANT_BANK_SCOPE_MISMATCH', 'actual bank mapping conflict is isolated')
  assert.equal(classify(new Error('HINDSIGHT_RETAIN_NOT_CONFIRMED')), 'RETAIN_NOT_CONFIRMED', 'unconfirmed retention is not reported as success')
  assert.equal(classify(new Error('SOURCE_RECORD_NOT_FOUND')), 'SOURCE_RECORD_NOT_FOUND', 'missing source is explicit')
  assert.equal(classify(new Error('SOURCE_RECORD_NOT_ELIGIBLE')), 'SOURCE_RECORD_NOT_ELIGIBLE', 'ineligible source is explicit')
  assert.equal(classify(new Error('HINDSIGHT_BANK_MAPPING_UNAVAILABLE')), 'HINDSIGHT_PROVIDER_FAILURE', 'temporary mapping read failure is retried')
  assert.equal(classify(new Error('HINDSIGHT_BANK_MAPPING_WRITE_FAILED')), 'HINDSIGHT_PROVIDER_FAILURE', 'temporary mapping write failure is retried')
  assert.equal(classify(new Error('ECONNRESET')), 'HINDSIGHT_PROVIDER_FAILURE', 'network failures are retried')
  assert.equal(classify('untrusted non-error input'), 'HINDSIGHT_PROVIDER_FAILURE', 'unknown values do not disclose upstream data')
  assert.equal(terminal('HINDSIGHT_PROVIDER_FAILURE', 1), false, 'transient errors are retried before attempt ceiling')
  assert.equal(terminal('HINDSIGHT_PROVIDER_FAILURE', 5), false, 'transient errors remain retryable at attempt five')
  assert.equal(terminal('HINDSIGHT_PROVIDER_FAILURE', 6), true, 'attempt ceiling dead-letters persistent failures')
  assert.equal(terminal('TENANT_BANK_SCOPE_MISMATCH', 1), true, 'verified tenant mismatch is not retried')
  assert.equal(terminal('SOURCE_RECORD_NOT_FOUND', 1), true, 'missing source is terminal')
  assert.equal(terminal('SOURCE_RECORD_NOT_ELIGIBLE', 1), true, 'ineligible source is terminal')
  assert.equal(terminal('HINDSIGHT_NOT_CONFIGURED', 1), false, 'temporary deployment configuration can recover')
  assert.equal(terminal('HINDSIGHT_PROVIDER_FAILURE', 0), true, 'invalid attempt counts fail closed')
  assert.equal(terminal('HINDSIGHT_PROVIDER_FAILURE', 1.5), true, 'fractional attempt counts fail closed')

  console.log('Idempotency and worker-policy tests passed: 10 scoped-key cases and 18 failure/retry classification cases.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
