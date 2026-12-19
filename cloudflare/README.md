# Cloudflare WAF deployment checklist

This project includes application-layer request filtering and headers, but it cannot activate a Cloudflare account WAF or guarantee protection from all attacks. Configure the edge controls in the Cloudflare dashboard for the production hostname.

## Recommended defensive baseline

1. **Proxy all public DNS records** for the application through Cloudflare. Do not publish an unproxied origin hostname.
2. In **Security → WAF**, enable the Cloudflare Managed Ruleset and the OWASP Core Ruleset where available on your plan. Start with managed defaults, inspect events, then tune false positives.
3. Enable bot protections available on your plan. Avoid blanket challenges on authenticated API calls until tested with the app.
4. Add rate-limit rules for `/api/auth/sign-in`, `/api/auth/sign-up`, `/api/internal/hindsight-worker`, and general `/api/*`. The application enforces independent hashed account-level limits and (only when explicitly trusted) Cloudflare-IP limits. Start the edge thresholds above the application thresholds to avoid penalizing normal retries; do not rate-limit the worker below the scheduler's expected cadence.
5. Enable DDoS protection and review Security Events regularly.
6. Enforce HTTPS and redirect HTTP to HTTPS.
7. Restrict origin ingress so it accepts traffic only from Cloudflare's published IP ranges (or use authenticated origin pulls / a tunnel). This prevents bypassing the edge WAF.
8. Only after the origin is restricted to Cloudflare, set `TRUST_CF_CONNECTING_IP=true`. Otherwise leave it `false`; clients can spoof forwarded IP headers when reaching the origin directly. When enabled, the application validates `CF-Connecting-IP` as an IPv4/IPv6 literal and hashes it before storing a rate-limit key.
9. Test sign-in, sign-up, normal Cloud Workspace operations, scheduled worker requests, and static assets after each WAF change.

## Rules to create (conceptual templates)

| Scope | Action | Notes |
|---|---|---|
| `/api/*` with methods other than GET/HEAD/OPTIONS and non-JSON content type | Block | App proxy already requires JSON for mutations. Verify provider callbacks before applying. |
| `/api/auth/sign-in` | Rate limit / challenge | Tune for legitimate retries and shared networks. |
| `/api/auth/sign-up` | Rate limit / challenge | Stronger threshold than ordinary API reads. App also applies a per-account quota. |
| `/api/auth/*` | Apply independent per-account limits; add per-IP limits only after trusted-origin setup | App hashes identifiers before persistence; raw email/IP values are not stored in rate-limit keys. |
| `/api/internal/hindsight-worker` | Allow only scheduler source where stable, plus app token | Never expose the worker token in a browser or public logs. |
| Known exploit signatures / managed rules | Managed challenge or block | Use managed ruleset detections; do not rely on a hand-written universal signature list. |

These are setup recommendations, not active firewall rules. Exact thresholds and dashboard features vary by Cloudflare plan and should be tested with real legitimate traffic before enforcing.
