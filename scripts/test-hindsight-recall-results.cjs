#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function main() {
  const root = path.resolve(__dirname, '..')
  const { classifyHindsightDemoRecallResult, summariseHindsightDemoRecallResults, summariseHindsightDemoRecallPayload } = await import(
    pathToFileURL(path.join(root, 'lib/server/hindsight-recall-results.mjs')),
  )
  const context = 'heilos-recalliq-synthetic-v1'
  const valid = (overrides = {}) => ({
    id: 'memory-1',
    type: 'experience',
    text: 'A verified synthetic benchmark fact.',
    context,
    ...overrides,
  })

  assert.equal(classifyHindsightDemoRecallResult(null, context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid(), '').status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult([], context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid({ id: '' }), context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid({ id: 'x'.repeat(161) }), context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid({ text: '   ' }), context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid({ type: 'secret' }), context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid({ context: '' }), context).status, 'invalid')
  assert.equal(classifyHindsightDemoRecallResult(valid({ context: 'another-customer' }), context).status, 'out_of_scope')
  assert.equal(classifyHindsightDemoRecallResult(valid(), context).status, 'verified')

  const longText = 'a'.repeat(2_000)
  const summary = summariseHindsightDemoRecallResults([
    valid({ id: 'accepted-1', text: longText }),
    valid({ id: 'wrong-customer', context: 'customer:other' }),
    null,
    valid({ id: '', context }),
    ...Array.from({ length: 13 }, (_, index) => valid({ id: `accepted-${index + 2}` })),
  ], context, 12)
  assert.equal(summary.memories.length, 12)
  assert.equal(summary.resultCount, 12)
  assert.equal(summary.memories[0].text.length, 1_800)
  assert.equal(summary.memories[0].scopeVerified, true)
  assert.equal(summary.suppressedOutOfScopeCount, 1)
  assert.equal(summary.suppressedInvalidResultCount, 2)
  assert.equal(summary.omittedByResultLimitCount, 2)

  const empty = summariseHindsightDemoRecallResults([], context)
  assert.deepEqual(empty, {
    memories: [], resultCount: 0, suppressedOutOfScopeCount: 0,
    suppressedInvalidResultCount: 0, omittedByResultLimitCount: 0,
  })
  assert.throws(() => summariseHindsightDemoRecallResults({}, context), /ARRAY/)
  assert.throws(() => summariseHindsightDemoRecallResults([], ''), /CONTEXT/)
  assert.throws(() => summariseHindsightDemoRecallResults([], context, 0), /LIMIT/)
  assert.throws(() => summariseHindsightDemoRecallResults([], context, 101), /LIMIT/)
  assert.throws(() => summariseHindsightDemoRecallPayload(null, context), /RESPONSE_INVALID/)
  assert.throws(() => summariseHindsightDemoRecallPayload({}, context), /RESPONSE_INVALID/)
  assert.throws(() => summariseHindsightDemoRecallPayload({ results: {} }, context), /RESPONSE_INVALID/)
  assert.equal(summariseHindsightDemoRecallPayload({ results: [] }, context).resultCount, 0)

  console.log('Hindsight recall-result tests passed: 26 assertions covering malformed envelopes/records, out-of-scope and verified results, bounded text, empty responses, truncation and invalid arguments.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
