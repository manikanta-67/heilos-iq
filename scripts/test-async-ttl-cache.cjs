#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function main() {
  const root = path.resolve(__dirname, '..')
  const { createAsyncTtlCache } = await import(pathToFileURL(path.join(root, 'lib/server/async-ttl-cache.mjs')))
  const cache = createAsyncTtlCache({ ttlMs: 60_000, maxEntries: 2 })

  let calls = 0
  const first = await cache.get('bank-a', async () => { calls += 1; return 'verified-a' })
  assert.equal(first, 'verified-a')
  assert.equal(await cache.get('bank-a', async () => { calls += 1; return 'unexpected' }), 'verified-a')
  assert.equal(calls, 1, 'a valid cached result skips the slow verifier')

  let release
  const gate = new Promise((resolve) => { release = resolve })
  const load = async () => { calls += 1; await gate; return 'verified-b' }
  const pendingA = cache.get('bank-b', load)
  const pendingB = cache.get('bank-b', load)
  release()
  assert.equal(await pendingA, 'verified-b')
  assert.equal(await pendingB, 'verified-b')
  assert.equal(calls, 2, 'parallel requests share one in-flight verification')

  await assert.rejects(cache.get('bank-fail', async () => { throw new Error('temporary failure') }), /temporary failure/)
  assert.equal(await cache.get('bank-fail', async () => { calls += 1; return 'recovered' }), 'recovered')
  assert.equal(calls, 3, 'failed verifications are not cached')

  assert.equal(await cache.get('bank-a', async () => { calls += 1; return 'refreshed' }, { forceRefresh: true }), 'refreshed')
  assert.equal(calls, 4, 'forceRefresh rechecks a previously verified bank')
  assert.equal(cache.size(), 2, 'the cache remains bounded')

  console.log('Hindsight async cache tests passed: cache hit, in-flight deduplication, failure recovery, force refresh and size bound.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
