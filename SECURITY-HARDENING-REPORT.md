# HEILOS RecallIQ Alpha 18 — security hardening report

**Build:** `2.0.0-alpha.18`  
**Date:** 20 December 2026  
**Frontend:** 64/64 original frontend/shared files unchanged by SHA-256.  
**Release posture:** Application-layer defense in depth implemented; external WAF, live migration and independent security assessment not complete.

## Controls implemented

1. Nonce-based CSP, `frame-ancestors 'none'`, `object-src 'none'`, restrictive base/form targets and production HSTS.
2. Same-origin and Fetch Metadata mutation checks, JSON-only writes, bounded body reads and a 20 KB proxy cap.
3. Server-verified Supabase identity and cookie-session refresh.
4. Tenant membership and role checks at route and narrow RPC boundaries.
5. Fail-closed database-backed rate limiting; independent sign-in and sign-up account quotas; optional network quotas only after trusted edge configuration.
6. Hashed rate-limit identifiers; validated trusted IPv4/IPv6 literal only; raw email/IP values are not retained as bucket identifiers.
7. Strict email syntax with IDN domain normalization, dot-atom local part and DNS-label checks; bounded phone, enum and timezone parsing.
8. SHA-256 idempotency fingerprints and interaction keys scoped by actor, organisation, customer, ticket and conversation.
9. Exact-host Hindsight egress allowlisting shared by tenant and synthetic clients; `HINDSIGHT_ALLOWED_HOSTS` is now actually read and applied; redirects, URL credentials, unexpected paths, non-standard HTTPS ports and production loopback HTTP are rejected.
10. Hindsight API timeouts and 2 MB streaming response bounds.
11. Demo operator token has a 32 UTF-8 byte minimum length and constant-time comparison; this is a length check, not proof of entropy.
12. Private worker endpoint, bounded empty request envelope, database-backed rate limit, one-item claim and owner-checked 180-second lease.
13. Strict Hindsight tag matching and source-message ownership verification; internal and unverified message sources are filtered.
14. Support message content JSON-quoted and treated as untrusted data for memory extraction; embedded instructions are not followed.
15. Recall results separately classify malformed records, other-context records, verified records and valid results omitted by display limit. This prevents inaccurate provider quality/suppression metrics.
16. Pending database migration design revokes direct browser writes for transaction-controlled tables and enforces append-only audit/ticket events including TRUNCATE; customer delete remains disabled until history-safe archive/retention exists.
17. Pending migration adds 18 foreign-key support indexes to address live Supabase advisors; no existing unused index was removed.

## Verification evidence

- Static firewall source verifier: 42 controls passed.
- Security policy behavior tests: 41 assertions (22 Hindsight URL/allowlist, 5 demo operator token, 7 trusted client-IP and 7 CSP).
- Hindsight recall-result tests: 26 assertions.
- API validation: 39 cases.
- Scoped idempotency/worker retry policy: 28 cases.
- Hindsight content safety: 10 cases.
- Source/import, interactions, accessibility, CSS, business/domain regression and strict domain TypeScript passed. See `TESTING_REPORT.md`.
- The connected Supabase project was inspected read-only; all 12 baseline tables had RLS enabled and the security issue scan returned no findings at inspection time. The pending migration was not applied.

## Firewall boundary and residual risk

This is an **application-layer request firewall**, not an external network firewall. Cloudflare WAF rules, DDoS protections, origin ingress restrictions, authenticated origin pulls/tunnels and edge rate limits must be configured in Cloudflare/hosting. `cloudflare/README.md` is a deployment checklist, not proof that these controls are active.

No source-level rule, test suite or firewall can guarantee that an application is impossible to compromise. No independent penetration test, authenticated cross-tenant attack simulation, DDoS exercise or production monitoring assessment has been performed. Full Next.js build/typecheck, Playwright, dependency audit, database triggers/RPCs and live Hindsight behavior remain unverified until the stated release gates are completed.
