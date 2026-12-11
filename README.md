# poe-charts

Path of Exile currency-exchange viewer.

`/` lists the top 50 pairs for a league and category: 24h volume, change, and a sparkline. `/chart` is a [lightweight-charts](https://tradingview.github.io/lightweight-charts/) view with candles, indicators, and drawings, loaded through SvelteKit remote functions.

Series are stored in Postgres. The downloader reads the public currency-exchange feed at `https://web.poecdn.com/api/currency-exchange/`.

## Requirements

- Bun 1.4.5 or later
- Docker, for Postgres

Set `DATABASE_URL` for Postgres. Copy [`.env.example`](.env.example) for local setup.

## Local setup

`docker compose up -d` starts only Postgres (`poe` / `poe_charts` on port 5432). The app service is behind the `app` profile.

```sh
docker compose up -d
cp .env.example .env
bun install
bun run db:migrate
bun run db:import
bun run dev
```

## Data

`bun run db:import` loads `static/markets` and sets the next change id from the matching `static/cache` snapshot. `bun run fetch` (`scripts/updateCache.ts`) pulls newer PoE1 PC pages into Postgres.

```sh
bun scripts/updateCache.ts [pc|poe2|all]
```

`pc` is the default. `all` fetches PoE1 PC, then PoE2.

Hour-aligned backfill:

```sh
bun scripts/downloadBatch.ts <start_id> <end_id> [batch_size|realm] [realm]
```

`start_id` and `end_id` are unix timestamps on the hour. Realm is `pc` or `poe2`. When `batch_size` is omitted, hours older than 24 hours are fetched 20 at a time and newer hours one at a time.

Other migration commands:

```sh
bun run db:migrate status
bun run db:migrate down
```

`down` reverts one migration. If `markets` already exists and there is no migration history, the first migration is recorded without running it.

## Read-only web database access

The data refresh publishes the chart options after market ticks are updated.
To republish them, run `bun scripts/refreshDatabase.ts all` with write credentials.
Until a league has a published body, the web app builds the JSON from reads and
returns it with `Cache-Control: no-store`.

After migrating the database, create a dedicated web login as the database administrator.
This example uses `psql` and prompts for the password.

```sql
CREATE ROLE poe_web LOGIN;
GRANT CONNECT ON DATABASE poe_charts TO poe_web;
GRANT USAGE ON SCHEMA public TO poe_web;
GRANT SELECT ON public.league_summary, public.markets, public.market_ticks, public.overview_groups TO poe_web;
\password poe_web
```

Set the web process's `DATABASE_URL` to the read-only login. For Compose, set
`APP_DATABASE_URL` to supply that URL to the web container. Give ingestion,
refresh, and migration commands a separate `DATABASE_URL` with write access.

## Docker app

`docker compose --profile app up --build` builds and serves the app with Bun on port 3000. `DATABASE_URL` inside that container points at the `postgres` service.

The Compose build uses `http://localhost:3000` as the public origin. Set `ORIGIN`
before building if users access the app through a different URL, such as a
reverse proxy. Vite reads `ORIGIN` from the build environment or its `.env` files
and sets SvelteKit's `paths.origin` for same-origin POSTs. For a prebuilt image
with no configured `paths.origin`, the Bun adapter also accepts `ORIGIN`
at runtime.

Migrations inside the image with the default local credentials:

```sh
docker compose --profile app run --rm app bun scripts/migrateDb.ts
```

With a read-only `APP_DATABASE_URL`, export the write URL as `DATABASE_URL` in
your shell and add `-e DATABASE_URL` to `docker compose run` before `app`.

## Analytics

Set `MATOMO_URL` in the server environment to a Matomo installation URL
such as `https://analytics.example.com/matomo/`, or to its full `matomo.php`
URL. Configure your reverse proxy to set `X-Matomo-Site-Id` to a positive
integer on page requests and on `POST /api/site-view`, overwriting any
client-supplied value. If the
header is missing or invalid, the app falls back to the deprecated
`MATOMO_SITE_ID` environment variable. Browser analytics requires a valid URL
and site ID. Docker Compose passes both environment variables to the app.

The browser loads the bundled Matomo 6.0.0 tracker when it has a view to
record. The tracker runs with its own cookies and browser feature detection
disabled. The app sets a first-party HttpOnly visitor ID cookie on the first
eligible tracking request. It expires after 90 days and is scoped to the
tracking endpoint. The proxy sends that ID, the canonical overview or ordered
chart pair URL, a fixed title, and the browser's User-Agent. Turning off browser
analytics in About clears the visitor ID cookie and saves the
opt-out in a separate first-party cookie for up to one year. Turning browser
analytics back on creates a new visitor ID on the next eligible view.
The tracker is distributed under the [BSD 3-Clause license](static/licenses/site-view-6.0.0.txt).

### Realm and league reports

For the Matomo site configured above, create two Custom Dimensions named
**Realm** and **League** with **Action** scope. Set
`MATOMO_REALM_DIMENSION_ID` and `MATOMO_LEAGUE_DIMENSION_ID` to the distinct
IDs assigned by Matomo. Docker Compose passes both settings to the app. An
unset or invalid ID omits that dimension. If both IDs are equal, both
dimensions are omitted.

Overview and chart page views include the selected realm (`pc` or `poe2`)
and the league name once the corresponding dimension is configured. The
settings leave the tracked URLs and page-view counts unchanged.

### Visitor IP forwarding

If every request to the app comes through trusted proxies, set
`ADDRESS_HEADER=X-Forwarded-For` and set `XFF_DEPTH` to the number of trusted
proxies in front of SvelteKit. Docker Compose passes both variables to the app.
For example, use `XFF_DEPTH=1` when a single trusted proxy appends the visitor's
address to the forwarding chain. Keep the app behind that trusted path so
clients cannot supply the trusted header directly. The app forwards the one
validated address resolved by SvelteKit. When `ADDRESS_HEADER` is unset or
the address cannot be resolved, the app omits the outgoing IP header.

Set `proxy_client_headers[] = HTTP_X_FORWARDED_FOR` under `[General]` in
Matomo's `config/config.ini.php`. Allow only trusted proxies to supply this
header to Matomo. To use IPs for location reports while avoiding storage of
full addresses, enable IP masking in Matomo under **Administration →
Privacy → Anonymize data**.

## Logging

The application server and maintenance commands write one JSON object per line to
stdout. Each record includes a UTC `timestamp`, `level`, `service`, `component`,
`event`, and `message`, plus fields specific to the event. Records carry
`traceId` and `spanId` when an OpenTelemetry span is active.
Writes are asynchronous. If stdout stalls and the 1 MiB queue fills, the logger
drops new records until there is space again, so serving requests can continue.

Set `LOG_LEVEL` in the process environment to `debug`, `info`, `warn`, or
`error`. The default is `info`, which also includes command reports such as
migration status. Docker Compose passes `LOG_LEVEL` through to the app.

HTTP access records cover 5xx responses and include the method, route template,
status, and duration. Unexpected server errors can also produce an exception
record, including when a remote function reports the failure inside its response.
Request bodies, query strings, and headers are excluded.

## Server tracing

Set `OTEL_ENDPOINT` in the built app's environment to enable OpenTelemetry tracing. Use the full
OTLP/HTTP protobuf traces URL, for example `http://collector:4318/v1/traces`. The collector must be
reachable from the app. Docker Compose passes `OTEL_ENDPOINT` through to the app container.

SvelteKit continues the W3C trace context from Traefik and records spans for server-side request
handling and loads. Application queries through Bun SQL appear as PostgreSQL client spans in the
same trace. Requests forwarded to Matomo have a client span with the upstream
status or a connection error code. Query parameter values and result data are excluded. The default sampler honors the
incoming sampling flag.
Spans are exported under the service name `poe-charts` unless `OTEL_SERVICE_NAME` is set in the app's
environment. An unset or empty `OTEL_ENDPOINT` disables tracing export.

## View metrics

The app exports two OpenTelemetry counters over OTLP/HTTP protobuf.

- `poe_charts.chart.views` counts initial chart commands that return market data, with `realm`, `league`, `base`, and `quote` attributes.
  The pair attributes use the display names from the selected realm's item catalog.
- `poe_charts.overview.views` counts successful overview queries
  with `realm` and `league` attributes.

Views served entirely from the browser cache produce no OTel view count.

If `OTEL_ENDPOINT` ends with `/v1/traces`, the app uses the matching
`/v1/metrics` URL. Set `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` to override
that URL or enable metrics on their own. Docker Compose passes this setting
to the app container. View metrics apply regardless of the Matomo opt-out
and include no visitor ID.

## Build

```sh
bun run build
bun run preview
```
