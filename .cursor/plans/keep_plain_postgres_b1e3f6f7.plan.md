---
name: Keep plain Postgres
overview: Live storage is 27 million hourly ticks in a 3 GB Postgres database. Chart and overview reads already seek `(market_id, ts)` and finish in a few tens of milliseconds, so TimescaleDB would not make them faster.
todos: []
isProject: false
---

# Keep market_ticks in Postgres

Leave [`market_ticks`](scripts/migrations/001_init.up.sql) as a normal table with primary key `(market_id, ts)`. Do not install TimescaleDB, and do not add a rollup table.

## What the live database shows

Measured on the live Postgres 18.7 database (`app` on `localhost:65432`) on 2026-12-01:

- **27,091,259 ticks** across **109,378** markets and **40** leagues. The database is **2,983 MB**. `market_ticks` is **1,978 MB** of heap and **854 MB** of indexes. `markets` is **142 MB**.
- Every stored timestamp is on the hour (`ts % 3600 = 0` for all 27,091,259 rows). The busiest Standard pairs have a median gap of exactly **3,600 seconds**, and no shorter gap.
- **Standard**: 8,226 markets, 3,977,044 ticks, from 2025-06-13 to 2026-12-01. A typical market has **3** ticks, the 90th percentile has **1,075**, and the busiest has **12,838** (one row an hour for the whole span).
- **Covens** (current league, since 2026-11-13): 4,549 markets, 508,604 ticks. Median **5** ticks, busiest **414**, which is an hourly row for the 18 days the league has existed.
- A 24-hour window is at most **25** ticks per market. Standard has **7,591** ticks across **969** markets in that window. Covens has **30,710** ticks across **1,945** markets.

The overview sums that window per currency pair through the primary key. With the window end passed in as a bound, the way [`listTopPairsByCategory`](src/lib/common/db/overview.ts) does it:

- Standard, **7,636** currency pairs: **23 ms**, 7,636 index scans, about 36,000 buffers.
- A 90-day chart read of the densest Standard pair ([`getMarketSeries`](src/lib/common/db/series.ts)): **2,159 rows in 3 ms**.

`shared_buffers` is 128 MB and `effective_cache_size` is 4 GB, so the machine can hold this database in page cache. The 24-hour working set is thousands of rows.

## Why TimescaleDB does not change these queries

The hot reads are one `market_id` plus a `ts` range: the chart, the 24-hour volume sum, and the sparkline. The primary key is already that lookup. A hypertable splits the table into time chunks, so one market’s range becomes one index probe per chunk. That is extra work for this access pattern.

The feed is already one row per hour. Candle bars start at 1 hour ([`ranges.ts`](src/lib/chart/ranges.ts)), and the sparkline buckets 30 minutes of hourly points in SQL. A continuous aggregate or an hourly rollup would store one row for each raw tick, so the 24-hour sum and the 90-day chart would read the same number of rows they read now.

Compression is the remaining Timescale feature. It would shrink about 2 GB of history that already fits in cache. Adopting it means a Timescale image, `shared_preload_libraries`, an integer time dimension, and a rewrite of `market_ticks` on the live cluster.

## When this is worth reopening

Reconsider a rollup, and only then TimescaleDB, if a later feed stores many ticks per hour. The signal is a 24-hour window of hundreds of ticks per active market, or a 90-day chart read that hits the 20,000-row cap in [`seriesLimits.ts`](src/lib/common/seriesLimits.ts). At today’s hourly grain, Standard’s busiest pair over 90 days is 2,159 rows.