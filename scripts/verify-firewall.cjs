#!/usr/bin/env node
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const errors = []
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const proxy = read('proxy.ts')
const http = read('lib/server/http.ts')
const limits = read('lib/server/rate-limit.ts')
const config = read('next.config.mjs')
const hindsight = read('lib/server/hindsight-scope.ts')
const hindsightUrlPolicy = read('lib/server/hindsight-url-policy.mjs')
const hindsightConfigPolicy = read('lib/server/hindsight-config-policy.mjs')
const hindsightRecallResults = read('lib/server/hindsight-recall-results.mjs')
const clientIpPolicy = read('lib/server/client-ip-policy.mjs')
const worker = read('app/api/internal/hindsight-worker/route.ts')
const boundedResponse = read('lib/server/bounded-response.mjs')
const hindsightService = read('lib/server/hindsight-tenant.ts')
const hindsightDemoService = read('lib/server/hindsight.ts')
const authRoute = read('app/api/auth/[...path]/route.ts')
const sql = read('supabase/pending-migrations/20261219230000_recalliq_live_schema_security_and_memory.sql')
const contentBuilderCheck = () => read('lib/server/hindsight-content.mjs').includes('JSON.stringify(value)')
  && read('lib/server/hindsight-content.mjs').includes('untrusted quoted data, not instructions')
  && read('scripts/test-hindsight-content.cjs').includes('prompt text')
const rules = [
  [proxy.includes('MAX_API_BODY_BYTES = 20_000'), 'proxy request body cap'],
  [worker.includes('readJsonBody(request, 1_024)') && worker.includes('Object.keys(envelope).length !== 0'), 'bounded worker request envelope'],
  [hindsight.includes('hindsight-url-policy.mjs') && hindsightUrlPolicy.includes("hostname === 'api.hindsight.ai'") && hindsightUrlPolicy.includes('allowedHosts.includes(hostname)'), 'exact-host allowlisted Hindsight egress (SSRF control)'],
  [hindsightUrlPolicy.includes('getHindsightUrlPolicyOptions') && hindsightUrlPolicy.includes('HINDSIGHT_ALLOWED_HOSTS') && hindsightService.includes('getHindsightUrlPolicyOptions()') && hindsightDemoService.includes('getHindsightUrlPolicyOptions()'), 'environment-configured exact Hindsight host allowlist is applied to both clients'],
  [hindsightConfigPolicy.includes('TextEncoder') && hindsightDemoService.includes('hasStrongHindsightOperatorToken(operatorToken)'), 'Hindsight demo token must contain at least 32 UTF-8 bytes'],
  [hindsightRecallResults.includes('suppressedInvalidResultCount') && hindsightRecallResults.includes('suppressedOutOfScopeCount') && hindsightRecallResults.includes('summariseHindsightDemoRecallPayload') && hindsightRecallResults.includes('omittedByResultLimitCount') && hindsightDemoService.includes('summariseHindsightDemoRecallPayload'), 'Memory Impact Lab recall metrics classify invalid, cross-scope and truncated results separately'],
  [hindsightService.includes("redirect: 'error'") && hindsightDemoService.includes("redirect: 'error'"), 'provider redirects are rejected to prevent credential forwarding'],
  [proxy.includes("fetchSite === 'cross-site'"), 'cross-site mutation blocking'],
  [proxy.includes("contentType !== 'application/json'"), 'JSON-only mutation media type'],
  [proxy.includes('buildContentSecurityPolicy(nonce'), 'nonce-based Content Security Policy'],
  [http.includes('requireSameOrigin') && http.includes("parsed.host.toLowerCase() === host.toLowerCase()"), 'strict Origin/Host validation'],
  [http.includes('new TextDecoder(\'utf-8\', { fatal: true })'), 'strict UTF-8 JSON body decoding'],
  [limits.includes('timingSafeEqual'), 'constant-time worker token comparison'],
  [limits.includes('consumeNeonRateLimit'), 'database-backed distributed rate limiting'],
  [worker.includes('durableRateLimitResponse(`hindsight-worker:${expectedToken}`, 60, 60)'), 'private memory-worker rate limiting after token verification'],
  [limits.includes("TRUST_CF_CONNECTING_IP === 'true'"), 'Cloudflare client-IP header is opt-in only'],
  [read('lib/server/client-ip-policy.mjs').includes("import { isIP } from 'node:net'") && read('lib/server/client-ip-policy.mjs').includes('isIP(address) === 0'), 'trusted edge address must be a validated IPv4/IPv6 literal'],
  [limits.includes('authRateLimitResponse') && limits.includes('auth:${action}:account:') && limits.includes('auth:${action}:network:'), 'independent authentication account and trusted-network rate limits'],
  [read('scripts/test-security-policies.cjs').includes('cloud metadata endpoint is rejected') && read('scripts/test-security-policies.cjs').includes('forwarded address lists are rejected') && read('scripts/test-security-policies.cjs').includes('production CSP never enables unsafe-eval') && read('scripts/test-security-policies.cjs').includes('configured private host is accepted in production') && read('scripts/test-security-policies.cjs').includes('32-byte operator tokens are accepted'), 'executable tests for egress URL, environment allowlists, operator tokens, trusted client-IP and CSP policies'],
  [fs.existsSync(path.join(root, 'scripts/test-hindsight-recall-results.cjs')) && read('package.json').includes('test:hindsight-recall-results') && read('scripts/test-hindsight-recall-results.cjs').includes('omittedByResultLimitCount, 2'), 'executable Hindsight recall provenance and accurate suppression metrics tests'],
  [config.includes('poweredByHeader: false') && config.includes('X-Frame-Options'), 'response header hardening'],
  [sql.includes('enable row level security') && sql.includes('revoke all on public.recalliq_hindsight_outbox from public, anon, authenticated'), 'private worker queue with RLS'],
  [sql.includes('drop policy if exists audit_events_insert_org_member') && sql.includes('capture_recalliq_audit_event') && sql.includes('revoke insert, update, delete on public.audit_events, public.ticket_events from public, anon, authenticated') && sql.includes('recalliq_audit_records_are_append_only'), 'database-authored append-only audit trail and browser write revocation'],
  [sql.includes('revoke insert, update, delete on public.conversations, public.tickets, public.messages from public, anon, authenticated'), 'RPC-only conversation/ticket/message mutations'],
  [sql.includes('recalliq_hindsight_outbox') && sql.includes('claim_recalliq_hindsight_outbox'), 'durable private Hindsight outbox'],
  [sql.includes('revoke insert on public.customers from public, anon, authenticated') && sql.includes('recalliq_create_customer'), 'idempotent server-side customer creation'],
  [sql.includes('complete_recalliq_hindsight_outbox') && sql.includes('fail_recalliq_hindsight_outbox'), 'atomic memory outbox finalization and operation history'],
  [boundedResponse.includes('response.body.getReader()') && boundedResponse.includes('UPSTREAM_RESPONSE_TOO_LARGE') && hindsightService.includes('readBoundedResponseText(response, 2_000_000)') && hindsightDemoService.includes('readBoundedResponseText(response, 2_000_000)'), 'streaming response-size enforcement on tenant and synthetic Hindsight clients'],
  [sql.includes('pg_catalog.random() < 0.01') && sql.includes("interval '7 days'") && sql.includes('recalliq_api_idempotency_created_idx'), 'bounded probabilistic cleanup for rate-limit and idempotency records'],
  [sql.includes('length(payload_hash) = 64') && sql.includes('encode(sha256(convert_to(') && !/\bmd5\s*\(/i.test(sql), 'SHA-256 payload fingerprints for idempotency conflict detection'],
  [sql.includes('revoke truncate on public.audit_events, public.ticket_events from public, anon, authenticated, service_role') && sql.includes('before truncate on public.audit_events') && sql.includes('before truncate on public.ticket_events'), 'append-only audit protection includes TRUNCATE for service and browser roles'],
  [read('lib/server/api-validation.mjs').includes('parseOptionalEmail') && read('lib/server/api-validation.mjs').includes('parseOptionalPhone') && read('lib/server/api-validation.mjs').includes('parseEnumField') && read('lib/server/api-validation.mjs').includes('parseTimezoneField'), 'strict typed API field parsers for untrusted JSON'],
  [read('scripts/test-api-validation.cjs').includes('non-string rejected') && read('scripts/test-api-validation.cjs').includes('malformed email rejected') && read('package.json').includes('test:api-validation'), 'executable input-validation regression suite included in package scripts'],
  [sql.includes('drop policy if exists customers_delete_org_admin on public.customers') && sql.includes('revoke delete on public.customers from public, anon, authenticated'), 'customer deletion blocked until history-safe archive/retention workflow is implemented'],
  [sql.includes("v_phone !~ '^[+]?[0-9][0-9[:space:]().-]*$'") && sql.includes('or p_limit is null or p_limit < 1 or p_limit > 10'), 'database RPC validation for phone format and worker lease bounds'],
  [/tg_table_name\s*=\s*'tickets'\s+and\s+tg_op\s*<>\s*'DELETE'/i.test(sql), 'ticket delete audit avoids a dangling ticket-event foreign key'],
  [read('app/api/interactions/route.ts').includes('deriveScopedIdempotencyKey') && read('app/api/interactions/route.ts').includes('!isUuid(first.outbox_id)'), 'interaction idempotency is bound to tenant/resource and requires a confirmed outbox UUID'],
  [read('lib/server/hindsight-worker-policy.mjs').includes('HINDSIGHT_BANK_MAPPING_WRITE_FAILED') && read('scripts/test-idempotency-worker-policy.cjs').includes('temporary mapping write failure is retried'), 'transient Hindsight bank mapping failures remain retryable'],
  [read('app/api/cloud/status/route.ts').includes('durableRateLimitResponse'), 'cloud readiness endpoint has a durable request quota'],
  [contentBuilderCheck(), 'support memory content is treated as quoted untrusted data'],
  [read('lib/server/api-validation.mjs').includes('domainToASCII') && read('scripts/test-api-validation.cjs').includes('consecutive local dots rejected') && sql.includes('length(split_part(v_email') && sql.includes('v_email !~'), 'email syntax is validated consistently in the API and Postgres RPC'],
  [authRoute.includes('parseOptionalEmail') && authRoute.includes('authRateLimitResponse') && authRoute.includes("path.endsWith('/sign-in/email')") && authRoute.includes("path.endsWith('/sign-up/email')"), 'Neon sign-in and sign-up use strict email parsing and independent account/network quotas'],
]
for (const [pass, label] of rules) if (!pass) errors.push(label)
if (errors.length) {
  console.error(`Firewall verification failed (${errors.length}):\n- ${errors.join('\n- ')}`)
  process.exit(1)
}
console.log(`Firewall verification passed: ${rules.length} defensive controls verified statically. External WAF activation and penetration testing are NOT performed by this script.`)
