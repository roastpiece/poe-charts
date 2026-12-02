# poe-charts

Path of Exile currency-exchange viewer.

`/` lists the top 50 pairs for a league and category: 24h volume, change, and a sparkline. `/chart` is a [lightweight-charts](https://tradingview.github.io/lightweight-charts/) view with candles, indicators, and drawings, loaded from `/api/market-series` and `/api/market-options`.

Series are stored in Postgres. The downloader reads the public currency-exchange feed at `https://web.poecdn.com/api/currency-exchange/`.

## Requirements

- Node
- pnpm
- Docker, for Postgres

Set `DATABASE_URL` for Postgres. Copy [`.env.example`](.env.example) for local setup.

## Local setup

`docker compose up -d` starts only Postgres (`poe` / `poe_charts` on port 5432). The app service is behind the `app` profile.

```sh
docker compose up -d
cp .env.example .env
pnpm install
pnpm db:migrate
pnpm db:import
pnpm dev
```

## Data

`pnpm db:import` loads `static/markets` and sets the next change id from the matching `static/cache` snapshot. `pnpm fetch` (`scripts/updateCache.ts`) pulls newer PoE1 PC pages into Postgres.

```sh
node scripts/updateCache.ts [pc|poe2|all]
```

`pc` is the default. `all` fetches PoE1 PC, then PoE2.

Hour-aligned backfill:

```sh
node scripts/downloadBatch.ts <start_id> <end_id> [batch_size|realm] [realm]
```

`start_id` and `end_id` are unix timestamps on the hour. Realm is `pc` or `poe2`. When `batch_size` is omitted, hours older than 24 hours are fetched 20 at a time and newer hours one at a time.

Other migration commands:

```sh
pnpm db:migrate status
pnpm db:migrate down
```

`down` reverts one migration. If `markets` already exists and there is no migration history, the first migration is recorded without running it.

## Docker app

`docker compose --profile app up --build` serves the built app on port 3000. `DATABASE_URL` inside that container points at the `postgres` service.

Migrations inside the image:

```sh
docker compose --profile app run --rm app node scripts/migrateDb.ts
```

## Server tracing

Set `OTEL_ENDPOINT` in the built app's environment to enable OpenTelemetry tracing. Use the full
OTLP/HTTP protobuf traces URL, for example `http://collector:4318/v1/traces`. The collector must be
reachable from the app. Docker Compose passes `OTEL_ENDPOINT` through to the app container.

The Node HTTP instrumentation continues the W3C trace context from Traefik, and SvelteKit adds spans
for server-side request handling and loads. PostgreSQL queries and pool operations appear in the
same trace. Query parameter values and result data are excluded. The default sampler honors the
incoming sampling flag.
Spans are exported under the service name `poe-charts` unless `OTEL_SERVICE_NAME` is set in the app's
environment. An unset or empty `OTEL_ENDPOINT` disables tracing export.

## Build

```sh
pnpm build
pnpm preview
```
