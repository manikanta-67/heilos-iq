#!/usr/bin/env node
'use strict'
const assert = require('node:assert/strict')

async function run() {
  const { readBoundedResponseText } = await import('../lib/server/bounded-response.mjs')

  assert.equal(await readBoundedResponseText(new Response('valid'), 16), 'valid')
  assert.equal(await readBoundedResponseText(new Response(null), 16), '')

  await assert.rejects(
    readBoundedResponseText(new Response('oversize', { headers: { 'content-length': '8' } }), 4),
    /UPSTREAM_RESPONSE_TOO_LARGE/,
    'declared content length should be rejected before buffering',
  )

  let cancelled = false
  const streamed = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('1234'))
      controller.enqueue(new TextEncoder().encode('5678'))
    },
    cancel() { cancelled = true },
  }))
  await assert.rejects(readBoundedResponseText(streamed, 5), /UPSTREAM_RESPONSE_TOO_LARGE/)
  assert.equal(cancelled, true, 'oversized upstream streams should be cancelled')

  const malformed = new Response(new Uint8Array([0xc3, 0x28]))
  await assert.rejects(readBoundedResponseText(malformed, 16), /UPSTREAM_RESPONSE_INVALID_ENCODING/)

  await assert.rejects(readBoundedResponseText(new Response('x'), 0), /valid bounded response size/)
  console.log('Upstream response boundary tests passed: normal, empty, declared oversize, streamed oversize cancellation, invalid UTF-8 and invalid limits.')
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
