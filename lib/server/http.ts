import { NextResponse, type NextRequest } from 'next/server'

export function jsonOk<T extends Record<string, unknown>>(data: T, status = 200) {
  return NextResponse.json({ ok: true, ...data }, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0', 'Pragma': 'no-cache' },
  })
}

export function jsonError(code: string, message: string, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, code, error: message, message }, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...extraHeaders },
  })
}

export async function readJsonBody(request: NextRequest, maximumBytes = 16_384): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') return null
  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) return null

  const reader = request.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maximumBytes) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }

  const complete = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    complete.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(complete))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}


const DEFAULT_PREVIEW_ORIGIN = 'https://manikanta-67.github.io'
const RENDER_API_HOST = 'heilos-iq-3cdq.onrender.com'

function previewOriginFor(request: NextRequest): string | null {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')?.toLowerCase()
  if (!origin || !host || host !== (process.env.RENDER_EXTERNAL_HOSTNAME ?? RENDER_API_HOST).toLowerCase()) return null
  try {
    const normalized = new URL(origin).origin
    const allowed = (process.env.PREVIEW_ALLOWED_ORIGINS ?? DEFAULT_PREVIEW_ORIGIN)
      .split(',').map((value) => value.trim()).filter(Boolean)
    return allowed.includes(normalized) ? normalized : null
  } catch {
    return null
  }
}

export function isAllowedPreviewOrigin(request: NextRequest): boolean {\n  return previewOriginFor(request) !== null\n}\n\n/** Only the two fixed-synthetic preview endpoints may be called cross-origin from GitHub Pages. */
export function requirePreviewOrigin(request: NextRequest): boolean {
  return requireSameOrigin(request) || previewOriginFor(request) !== null
}

export function withPreviewCors<T extends NextResponse>(response: T, request: NextRequest): T {
  const origin = previewOriginFor(request)
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin)
    response.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type')
    response.headers.set('Access-Control-Max-Age', '600')
    response.headers.append('Vary', 'Origin')
  }
  return response
}

export function previewCorsOptions(request: NextRequest) {
  const origin = previewOriginFor(request)
  if (!origin) return new NextResponse(null, { status: 403 })
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
      'Vary': 'Origin',
    },
  })
}

/** Reject cross-site browser writes. All app mutations are same-origin fetches. */
export function requireSameOrigin(request: NextRequest): boolean {
  const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase()
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || !host) return false
  try {
    const parsed = new URL(origin)
    return parsed.host.toLowerCase() === host.toLowerCase()
      && (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  } catch {
    return false
  }
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function cleanText(value: unknown, maximumLength: number): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim()
  if (!normalized || normalized.length > maximumLength) return null
  return normalized
}

export function safeString(value: unknown, maximumLength = 200): string | null {
  return typeof value === 'string' && value.length <= maximumLength ? value : null
}
