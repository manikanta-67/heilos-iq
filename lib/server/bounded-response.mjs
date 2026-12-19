/**
 * Read an upstream response without allowing an oversized body to be buffered.
 * The limit is enforced on decoded stream bytes, not JavaScript string length,
 * because Content-Length can describe a compressed representation.
 * @param {Response} response
 * @param {number} maximumBytes
 * @returns {Promise<string>}
 */
export async function readBoundedResponseText(response, maximumBytes) {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1 || maximumBytes > 10_000_000) {
    throw new TypeError('A valid bounded response size is required.')
  }

  const declaredLength = response.headers.get('content-length')
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength)
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0 || parsedLength > maximumBytes) {
      await response.body?.cancel().catch(() => undefined)
      throw new Error('UPSTREAM_RESPONSE_TOO_LARGE')
    }
  }

  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maximumBytes) {
        await reader.cancel().catch(() => undefined)
        throw new Error('UPSTREAM_RESPONSE_TOO_LARGE')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('UPSTREAM_RESPONSE_INVALID_ENCODING')
  }
}
