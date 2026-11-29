---
name: Public access hardening
overview: Keep basic auth in place, and make the public path safe to open later by bounding series queries and adding ingress rate limits, security headers, a pinned Anubis image, and a network policy.
todos:
  - id: series-cap
    content: Reject series ranges wider than 90 days or denser than 20,000 ticks.
    status: pending
  - id: chart-all
    content: Load the All range as backward 90-day chunks.
    status: pending
  - id: ingress
    content: Add rate limit and security headers, pin Anubis, and drop Service port 3000.
    status: pending
  - id: netpol
    content: "NetworkPolicy: Traefik to port 8080 only, plus DB, DNS, and HTTPS egress."
    status: pending
isProject: false
---

# Harden poe-charts for public access

Basic auth stays in the ingress chain, so applying this does not publish the site. The controls below are what still matter once that middleware is removed.

```mermaid
flowchart LR
  client[Internet] --> traefik[Traefik TLS]
  traefik --> limit[Rate limit]
  limit --> ban[fail2ban on 401]
  ban --> auth[Basic auth]
  auth --> anubis[Anubis]
  anubis --> app[App port 3000]
```

## Bound the series API

The chart sends explicit `start` and `end`, so `MAX_HOURS` in [src/routes/api/market-series/+server.ts](src/routes/api/market-series/+server.ts) never applies. Presets up to 3 months stay one request. `All` currently sends `start=0`.

- Add a shared limit of 90 days (`24 * 90 * 3600` seconds), matching the `3m` preset in [src/routes/chart/+page.svelte](src/routes/chart/+page.svelte).
- Reject a larger span with HTTP 400. Do not clamp, because the client caches a range as fully loaded.
- In `getMarketSeries` ([src/lib/db/markets.ts](src/lib/db/markets.ts)), read at most 20,001 ticks. If that many come back, return 400 instead of a truncated body.
- Change `All` in [src/routes/chart/+page.svelte](src/routes/chart/+page.svelte) to walk backward from the newest timestamp in 90-day chunks, reusing `fetchRange`, and stop on an empty chunk. Fit the chart once after the last chunk. Shorter presets stay a single request.

## Ingress controls

Edit [poe-charts-app.yaml](/home/michael/repos/roastpiece/assrape-infra/app/poe-charts/poe-charts-app.yaml) only. Leave the basic-auth Secret and the `401` fail2ban rule as they are.

- Add a Traefik `headers` middleware: `X-Content-Type-Options`, deny framing, `Referrer-Policy`, and HSTS. Skip Content-Security-Policy so SvelteKit’s inline hydration keeps working.
- Add a Traefik `rateLimit` middleware of about 5 requests/second with a burst of 60, keyed by the client address Traefik already sees (`externalTrafficPolicy: Local`). The burst covers the JS bundle plus one chart load. `All` fetches its chunks one at a time.
- Chain them as rate limit, then fail2ban, then basic auth, then headers. Point the existing Ingress at that chain.
- Pin Anubis to `ghcr.io/techarohq/anubis:v1.28.2` and set `imagePullPolicy: IfNotPresent`. Leave `OG_PASSTHROUGH` on; the rate limit and query cap cover clients that skip the challenge.
- Remove Service port 3000 so the Service only exposes Anubis on 8080.
- Add the same non-root security context already used by the app containers to the backfill Job. On the `postgres:17-alpine` wait containers, drop capabilities and set `runAsNonRoot` without forcing uid 1000.

## Keep port 3000 off the cluster network

Anubis and the app share a pod, and Anubis calls `localhost:3000`, which NetworkPolicy does not affect.

- Add a NetworkPolicy selecting `app.kubernetes.io/name: poe-charts-app`.
- Ingress: only Traefik pods in `kube-system` to port 8080.
- Egress: DNS in `kube-system` (UDP/TCP 53), CloudNativePG pods labeled `cnpg.io/cluster: poe-charts-db` on 5432, and TCP 443 for the cache updater.
- Do not default-deny the whole `poe-charts` namespace. The database pods live there, and a namespace-wide deny would cut off the CloudNativePG operator.

When basic auth is removed later, delete it from this chain and retarget fail2ban away from `401`. No other public control depends on it.
