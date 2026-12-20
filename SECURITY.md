# HEILOS RecallIQ security model

## Security boundary

RecallIQ uses defense in depth: a reverse-proxy/WAF at the edge, a Next.js request proxy, route-level authentication and validation, database-backed rate limits, Supabase RLS, tenant-scoped constraints, and server-only provider credentials. No single firewall or security header makes an internet-facing application unhackable.

## Implemented in this source package

- Supabase user verification with server-side `getUser()` before protected operations.
- Cookie-authenticated mutation origin checks and `Sec-Fetch-Site` cross-site rejection.
- JSON-only API mutations and streaming body-size enforcement in route handlers; proxy also rejects oversized declared request bodies. Hindsight upstream responses are read through a streaming byte cap before parsing.
- Nonce-based Content Security Policy and secure response headers; production HSTS.
- Database-backed distributed rate limiting; failure is closed (503), not bypassed. Sign-in/sign-up use independent account quotas and trusted-network quotas when the origin is safely behind Cloudflare; IP literals are validated and hashed before persistence.
- Constant-time comparison for the internal worker bearer token; minimum 32-byte token requirement.
- Cloudflare client-IP header is ignored unless `TRUST_CF_CONNECTING_IP=true` is explicitly set after direct-origin traffic has been blocked.
- Service credentials and provider API keys are server-only.
- Tenant scoping through `organisation_members`, verified by Supabase RLS and database RPCs.
- Idempotency for organisation, customer, ticket and message creation; customer and ticket requests from the unchanged UI receive short-window server-generated retry keys.
- Outbox leases, bounded retries and dead-letter handling for Hindsight retention.
- Hindsight memory banks are mapped per organisation/customer; every recall is restricted by strict tenant/customer tags and then source-verified against the `messages` table. Both Hindsight clients enforce an exact-host egress allowlist, reject redirects, apply timeouts and enforce streaming response byte caps.
- Audit and ticket-event inserts are authored by database triggers after the additive migration is applied; append-only triggers reject application-level updates and deletes, including service-role DML.

## Not yet verified / external controls

- Cloudflare WAF managed rules and rate-limit rules are not activated by this code. Follow `cloudflare/README.md` in the Cloudflare account.
- Origin IP lockdown is not performed by application code; configure it at the hosting/network layer before enabling trusted Cloudflare IP headers.
- External penetration testing, DDoS simulation, abuse testing and production monitoring have not been performed.
- The additive database migration has not been applied to the live project; audit-trigger behavior and cross-tenant tests remain release gates.
- Hindsight is disabled by default and live provider operations have not been tested without production credentials.

## Production secrets

Use `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only for browser-safe Supabase configuration. Use `SUPABASE_SECRET_KEY` only on the server. Keep `SUPABASE_SERVICE_ROLE_KEY` only as a legacy transition fallback. Never expose any server secret through a `NEXT_PUBLIC_` variable, client component, public log, or repository.

Generate `MEMORY_WORKER_TOKEN` from at least 32 cryptographically random bytes. Rotate it immediately if it is exposed. Do not enable tenant memory until data-processing, retention, access and deletion rules have been reviewed.

## Security incident response

1. Disable affected integrations with environment flags and rotate compromised secrets.
2. Preserve relevant audit and provider logs.
3. Revoke exposed user sessions and suspicious application tokens.
4. Identify affected organisations and records before making destructive changes.
5. Restore from verified backups and document remediation.

## Dependency security checkpoint (19 December 2026)

The declared direct dependency versions include Next.js 16.5.3, React/React DOM 19.3.1 and `@supabase/supabase-js` 2.120.1. Next.js 16 is an Active LTS line; the 16.5.3 package is newer than the 16.5.2 December security-fix threshold. React 19.3.1 is the patched release named by the React Server Components security advisory, and Supabase JS 2.120.1 is the current SDK release recorded in the official repository at this checkpoint. These version checks reduce known exposure but are not a substitute for a lockfile-backed transitive dependency audit.

The repository contains a committed `pnpm-lock.yaml` with integrity hashes. On the security-hardening pull request, GitHub Actions successfully completed `pnpm install --frozen-lockfile` and `pnpm audit --audit-level=high` on 20 December 2026. This confirms no high- or critical-severity audit finding blocked that run; it does not mean there are no low/moderate advisories and it is not a substitute for reviewing future advisories. A CodeQL workflow has also been added and its initial run is pending at this checkpoint. The full browser quality workflow still needs to complete; previous runs failed in Playwright UI assertions/timeouts, so release verification is not green. Recheck advisories before each production release.
