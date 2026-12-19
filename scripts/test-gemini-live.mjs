#!/usr/bin/env node
// Explicit opt-in live smoke test. It makes one billable Gemini generateContent request.
// Never prints the credential or the provider's raw response body.
const apiKey = process.env.GEMINI_API_KEY?.trim()
const model = process.env.GEMINI_MODEL?.trim()

if (!apiKey || !model) {
  console.error('Set GEMINI_API_KEY and GEMINI_MODEL in .env.local before running this test.')
  process.exit(2)
}
if (model.length > 100 || !/^[a-zA-Z0-9._-]+$/.test(model)) {
  console.error('GEMINI_MODEL must be a valid Gemini model identifier.')
  process.exit(2)
}

let response
try {
  response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(45_000),
    headers: {
      'x-goog-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Return status READY in the required JSON object.' }] }],
      generationConfig: {
        maxOutputTokens: 80,
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: 'object',
          properties: { status: { type: 'string', enum: ['READY'] } },
          required: ['status'],
          propertyOrdering: ['status'],
        },
      },
    }),
  })
} catch (error) {
  console.error(`Gemini connection test failed: ${error instanceof Error ? error.name : 'network error'}`)
  process.exit(1)
}

let payload = null
try { payload = await response.json() } catch { /* invalid JSON is handled below */ }
if (!response.ok) {
  const message = typeof payload?.error?.message === 'string' ? payload.error.message : ''
  if (response.status === 401 || response.status === 403 || /api key.{0,80}(not valid|invalid)|invalid api key/i.test(message)) {
    console.error('Gemini rejected the configured API credential or project permissions.')
  } else if (response.status === 404 || payload?.error?.status === 'NOT_FOUND' || /model.{0,100}(not found|does not exist|not available|unsupported)/i.test(message)) {
    console.error('The configured Gemini model was not found or is not available to this API project.')
  } else if (response.status === 429) {
    console.error('Gemini rate limit or quota was reached.')
  } else {
    console.error(`Gemini generateContent returned HTTP ${response.status}. Check model settings and provider status.`)
  }
  process.exit(1)
}

const text = Array.isArray(payload?.candidates?.[0]?.content?.parts)
  ? payload.candidates[0].content.parts.map((part) => typeof part?.text === 'string' ? part.text : '').join('\n')
  : ''
let parsed = null
try { parsed = JSON.parse(text) } catch { /* reject below */ }
if (payload?.candidates?.[0]?.finishReason !== 'STOP' || parsed?.status !== 'READY') {
  console.error('Gemini responded, but the structured output did not pass validation.')
  process.exit(1)
}
console.log(`Gemini live smoke test passed. generateContent authenticated and model "${model}" returned valid structured output.`)
