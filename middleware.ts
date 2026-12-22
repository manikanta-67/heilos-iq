import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { buildContentSecurityPolicy } from '@/lib/security-policy.mjs'
import { isAllowedPreviewOrigin } from '@/lib/server/http'

const MAX_API_BODY_BYTES = 20_000

/**
 * Edge-compatible request firewall and nonce/session middleware.
 * Uses Web Crypto APIs so the middleware stays compatible with Cloudflare Workers.
 * This is defense-in-depth; auth, tenant permissions and rate limits are also
 * enforced in Route Handlers and PostgreSQL. It is not a substitute for WAF.
 */
export async function middleware(request: NextRequest) {
  const requestId = crypto.randomUUID()
  const isDevelopment = process.env.NODE_ENV === 'development'
  const nonceBytes = crypto.getRandomValues(new Uint8Array(24))
  const nonce = btoa(String.fromCharCode(...nonceBytes))
  const contentSecurityPolicy = buildContentSecurityPolicy(nonce, isDevelopment)
  const pathname = request.nextUrl.pathname
  const isApi = pathname === '/api' || pathname.startsWith('/api/')
  const isPublicPreviewApi = pathname === '/api/demo/assistant' || pathname === '/api/hindsight-demo'
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())

  if (isApi && isMutation) {
    const lengthHeader = request.headers.get('content-length')
    const declaredLength = lengthHeader ? Number(lengthHeader) : 0
    if (lengthHeader && (!Number.isFinite(declaredLength) || declaredLength < 0 || declaredLength > MAX_API_BODY_BYTES)) {
      return securityResponse(NextResponse.json({ ok: false, code: 'REQUEST_TOO_LARGE', message: 'The request exceeds the allowed size.' }, { status: 413 }), contentSecurityPolicy, requestId)
    }
    const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase()
    if (fetchSite === 'cross-site' && !(isPublicPreviewApi && isAllowedPreviewOrigin(request))) {
      return securityResponse(NextResponse.json({ ok: false, code: 'CROSS_SITE_BLOCKED', message: 'Cross-site API mutations are not allowed.' }, { status: 403 }), contentSecurityPolicy, requestId)
    }
    const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
    if (contentType !== 'application/json') {
      return securityResponse(NextResponse.json({ ok: false, code: 'UNSUPPORTED_MEDIA_TYPE', message: 'API mutations must use application/json.' }, { status: 415 }), contentSecurityPolicy, requestId)
    }
  }

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('x-request-id', requestId)
  requestHeaders.set('Content-Security-Policy', contentSecurityPolicy)

  let response = NextResponse.next({ request: { headers: requestHeaders } })
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // Protected Route Handlers revalidate identity themselves; Proxy only refreshes SSR cookies.
  if (!isApi && supabaseUrl && supabaseKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseKey, {
        cookies: {
          getAll() { return request.cookies.getAll() },
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value, options }) => request.cookies.set(name, value))
            requestHeaders.set('cookie', request.cookies.toString())
            response = NextResponse.next({ request: { headers: requestHeaders } })
            cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: 'lax',
              secure: !isDevelopment,
              path: '/',
            }))
            Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value))
          },
        },
      })
      await supabase.auth.getClaims()
    } catch {
      // Public demo UI remains available during auth outages; protected routes fail closed.
    }
  }

  response.headers.set('Content-Security-Policy', contentSecurityPolicy)
  response.headers.set('X-Request-ID', requestId)
  if (request.headers.get('accept')?.includes('text/html') || isApi) {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0')
    response.headers.set('Pragma', 'no-cache')
  }
  return applySecurityHeaders(response)
}

function securityResponse(response: NextResponse, csp: string, requestId: string) {
  response.headers.set('Content-Security-Policy', csp)
  response.headers.set('X-Request-ID', requestId)
  response.headers.set('Cache-Control', 'private, no-store, max-age=0')
  response.headers.set('Pragma', 'no-cache')
  return applySecurityHeaders(response)
}

function applySecurityHeaders(response: NextResponse) {
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  response.headers.set('Origin-Agent-Cluster', '?1')
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()')
  if (process.env.NODE_ENV === 'production') response.headers.set('Strict-Transport-Security', 'max-age=63072000')
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}
