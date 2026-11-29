import type { PoolClient } from 'pg';
import type { ExchangeMarket, ExchangeResponse, MarketSeriesEntry } from '../interfaces.ts';
import { getPool } from './pool.ts';

export type TickRow = {
	ts: number;
	highRatioBase: number;
	highRatioQuote: number;
	lowRatioBase: number;
	lowRatioQuote: number;
	volumeBase: number;
	volumeQuote: number;
	highStockBase: number;
	highStockQuote: number;
	lowStockBase: number;
	lowStockQuote: number;
};

export type StoredMarket = {
	league: string;
	marketId: string;
	fileKey: string;
	baseItem: string;
	quoteItem: string;
	data: MarketSeriesEntry[];
};

type Queryable = Pick<PoolClient, 'query'>;

const TICK_COLUMNS = [
	'market_id',
	'ts',
	'high_ratio_base',
	'high_ratio_quote',
	'low_ratio_base',
	'low_ratio_quote',
	'volume_base',
	'volume_quote',
	'high_stock_base',
	'high_stock_quote',
	'low_stock_base',
	'low_stock_quote'
] as const;

const amount = (record: Record<string, number> | undefined, key: string): number => {
	const value = record?.[key];
	if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
	return Math.trunc(value);
};

const pairRecord = (base: string, quote: string, baseValue: number, quoteValue: number): Record<string, number> => {
	return { [base]: baseValue, [quote]: quoteValue };
};

export const tickFromMarket = (market: ExchangeMarket, timestamp: number): TickRow => {
	const [base, quote] = market.market_pair;
	return {
		ts: timestamp,
		highRatioBase: amount(market.highest_ratio, base),
		highRatioQuote: amount(market.highest_ratio, quote),
		lowRatioBase: amount(market.lowest_ratio, base),
		lowRatioQuote: amount(market.lowest_ratio, quote),
		volumeBase: amount(market.volume_traded, base),
		volumeQuote: amount(market.volume_traded, quote),
		highStockBase: amount(market.highest_stock, base),
		highStockQuote: amount(market.highest_stock, quote),
		lowStockBase: amount(market.lowest_stock, base),
		lowStockQuote: amount(market.lowest_stock, quote)
	};
};

export const toSeriesEntry = (base: string, quote: string, tick: TickRow): MarketSeriesEntry => {
	return {
		timestamp: tick.ts,
		highest_ratio: pairRecord(base, quote, tick.highRatioBase, tick.highRatioQuote),
		lowest_ratio: pairRecord(base, quote, tick.lowRatioBase, tick.lowRatioQuote),
		volume_traded: pairRecord(base, quote, tick.volumeBase, tick.volumeQuote),
		highest_stock: pairRecord(base, quote, tick.highStockBase, tick.highStockQuote),
		lowest_stock: pairRecord(base, quote, tick.lowStockBase, tick.lowStockQuote)
	};
};

const tickFromRow = (row: Record<string, number>): TickRow => {
	return {
		ts: row.ts,
		highRatioBase: row.high_ratio_base,
		highRatioQuote: row.high_ratio_quote,
		lowRatioBase: row.low_ratio_base,
		lowRatioQuote: row.low_ratio_quote,
		volumeBase: row.volume_base,
		volumeQuote: row.volume_quote,
		highStockBase: row.high_stock_base,
		highStockQuote: row.high_stock_quote,
		lowStockBase: row.low_stock_base,
		lowStockQuote: row.low_stock_quote
	};
};

export const isPrivateLeague = (league: string): boolean => league.includes('(PL');

export const isHardcoreLeague = (league: string): boolean => /^HC\b/i.test(league) || /\bHardcore\b/i.test(league);

export const isStandardLeague = (league: string): boolean => league.toLowerCase() === 'standard';

export type LeagueSummary = {
	league: string;
	latestTs: number | null;
};

export const pickDefaultLeague = (leagues: LeagueSummary[]): string => {
	if (leagues.length === 0) return '';

	const newestTs = leagues[0]?.latestTs ?? null;
	const atNewest = leagues.filter((entry) => entry.latestTs === newestTs);
	const softcore = atNewest.filter((entry) => !isHardcoreLeague(entry.league));
	const challenge = softcore.filter((entry) => !isStandardLeague(entry.league));
	return challenge[0]?.league ?? softcore[0]?.league ?? leagues[0].league;
};

type LeagueVariant = 'normal' | 'hardcore' | 'ruthless' | 'hc-ruthless';

const LEAGUE_VARIANT_ORDER: LeagueVariant[] = ['normal', 'hardcore', 'ruthless', 'hc-ruthless'];

const leagueVariant = (league: string): { base: string; variant: LeagueVariant } => {
	const hcRuthless =
		league.match(/^HC Ruthless\s+(.+)$/i) ??
		league.match(/^HC R\s+(.+)$/i) ??
		league.match(/^Hardcore Ruthless\s+(.+)$/i);
	if (hcRuthless?.[1]) return { base: hcRuthless[1], variant: 'hc-ruthless' };

	const ruthless = league.match(/^Ruthless\s+(.+)$/i);
	if (ruthless?.[1]) return { base: ruthless[1], variant: 'ruthless' };

	const hardcore = league.match(/^Hardcore\s+(.+)$/i) ?? league.match(/^HC\s+(.+)$/i);
	if (hardcore?.[1]) return { base: hardcore[1], variant: 'hardcore' };

	return { base: league, variant: 'normal' };
};

export const sortLeagueSummaries = (leagues: LeagueSummary[]): LeagueSummary[] => {
	const byFreshness = [...leagues].sort((a, b) => {
		const aTs = a.latestTs ?? Number.NEGATIVE_INFINITY;
		const bTs = b.latestTs ?? Number.NEGATIVE_INFINITY;
		if (aTs !== bTs) return bTs - aTs;
		return a.league.localeCompare(b.league);
	});

	const defaultName = pickDefaultLeague(byFreshness);
	const parsedDefault = leagueVariant(defaultName);
	if (!defaultName || parsedDefault.variant !== 'normal' || isStandardLeague(defaultName)) {
		return byFreshness;
	}

	const defaults = new Map<LeagueVariant, LeagueSummary>();
	const rest: LeagueSummary[] = [];
	for (const entry of byFreshness) {
		const parsed = leagueVariant(entry.league);
		if (parsed.base.toLowerCase() === parsedDefault.base.toLowerCase() && !defaults.has(parsed.variant)) {
			defaults.set(parsed.variant, entry);
			continue;
		}
		rest.push(entry);
	}

	const orderedDefaults = LEAGUE_VARIANT_ORDER.flatMap((variant) => {
		const entry = defaults.get(variant);
		return entry ? [entry] : [];
	});
	return [...orderedDefaults, ...rest];
};

export const upsertMarket = async (
	client: Queryable,
	league: string,
	marketId: string,
	baseItem: string,
	quoteItem: string
): Promise<number> => {
	const result = await client.query<{ id: number }>(
		`INSERT INTO markets (league, market_id, base_item, quote_item)
		 VALUES ($1, $2, $3, $4)
		 ON CONFLICT (league, market_id) DO UPDATE SET
		   base_item = EXCLUDED.base_item,
		   quote_item = EXCLUDED.quote_item
		 RETURNING id`,
		[league, marketId, baseItem, quoteItem]
	);
	return result.rows[0].id;
};

export const insertTicks = async (client: Queryable, marketPk: number, ticks: TickRow[]): Promise<void> => {
	const unique = new Map<number, TickRow>();
	for (const tick of ticks) unique.set(tick.ts, tick);
	const rows = Array.from(unique.values());
	const batchSize = 500;

	for (let offset = 0; offset < rows.length; offset += batchSize) {
		const batch = rows.slice(offset, offset + batchSize);
		const values: number[] = [];
		const tuples: string[] = [];

		for (const tick of batch) {
			const base = values.length;
			values.push(
				marketPk,
				tick.ts,
				tick.highRatioBase,
				tick.highRatioQuote,
				tick.lowRatioBase,
				tick.lowRatioQuote,
				tick.volumeBase,
				tick.volumeQuote,
				tick.highStockBase,
				tick.highStockQuote,
				tick.lowStockBase,
				tick.lowStockQuote
			);
			const placeholders = TICK_COLUMNS.map((_, index) => `$${base + index + 1}`);
			tuples.push(`(${placeholders.join(', ')})`);
		}

		await client.query(
			`INSERT INTO market_ticks (${TICK_COLUMNS.join(', ')})
			 VALUES ${tuples.join(', ')}
			 ON CONFLICT (market_id, ts) DO NOTHING`,
			values
		);
	}
};

const writeExchangePage = async (
	client: Queryable,
	data: ExchangeResponse,
	timestamp: number
): Promise<void> => {
	const markets = new Map<string, ExchangeMarket>();
	for (const market of data.markets) {
		if (isPrivateLeague(market.league)) continue;
		if (market.market_pair.length < 2) continue;
		markets.set(`${market.league}\0${market.market_id}`, market);
	}

	for (const market of markets.values()) {
		const [base, quote] = market.market_pair;
		const marketPk = await upsertMarket(client, market.league, market.market_id, base, quote);
		await insertTicks(client, marketPk, [tickFromMarket(market, timestamp)]);
	}
};

export const saveExchangePage = async (data: ExchangeResponse, timestamp: number): Promise<void> => {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		await writeExchangePage(client, data, timestamp);

		await client.query(
			`INSERT INTO sync_state (id, next_change_id)
			 VALUES (true, $1)
			 ON CONFLICT (id) DO UPDATE SET
			   next_change_id = EXCLUDED.next_change_id,
			   updated_at = now()`,
			[data.next_change_id]
		);

		await client.query('COMMIT');
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
};

export type ExchangePage = {
	data: ExchangeResponse;
	timestamp: number;
};

export const saveExchangeBatch = async (pages: ExchangePage[], nextChangeId: number): Promise<void> => {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		for (const page of pages) {
			await writeExchangePage(client, page.data, page.timestamp);
		}

		await client.query(
			`INSERT INTO batch_sync_state (id, next_change_id)
			 VALUES (true, $1)
			 ON CONFLICT (id) DO UPDATE SET
			   next_change_id = EXCLUDED.next_change_id,
			   updated_at = now()`,
			[nextChangeId]
		);

		await client.query('COMMIT');
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
};

export const getBatchNextChangeId = async (): Promise<number | null> => {
	const result = await getPool().query<{ next_change_id: number }>(
		'SELECT next_change_id FROM batch_sync_state WHERE id = true'
	);
	return result.rows[0]?.next_change_id ?? null;
};

export const getNextChangeId = async (): Promise<number | null> => {
	const result = await getPool().query<{ next_change_id: number }>(
		'SELECT next_change_id FROM sync_state WHERE id = true'
	);
	return result.rows[0]?.next_change_id ?? null;
};

export const setNextChangeId = async (nextChangeId: number): Promise<void> => {
	await getPool().query(
		`INSERT INTO sync_state (id, next_change_id)
		 VALUES (true, $1)
		 ON CONFLICT (id) DO UPDATE SET
		   next_change_id = GREATEST(sync_state.next_change_id, EXCLUDED.next_change_id),
		   updated_at = now()`,
		[nextChangeId]
	);
};

export const listLeagues = async (): Promise<LeagueSummary[]> => {
	const result = await getPool().query<{ league: string; latest_ts: string | number | null }>(
		`SELECT m.league, MAX(t.ts) AS latest_ts
		 FROM markets m
		 LEFT JOIN market_ticks t ON t.market_id = m.id
		 GROUP BY m.league
		 ORDER BY latest_ts DESC NULLS LAST, m.league`
	);
	const summaries = result.rows.map((row) => {
		const latestTs = row.latest_ts == null ? null : Number(row.latest_ts);
		return {
			league: row.league,
			latestTs: latestTs != null && Number.isFinite(latestTs) ? latestTs : null
		};
	});
	return sortLeagueSummaries(summaries);
};

export type MarketListEntry = {
	fileKey: string;
	baseItem: string;
	quoteItem: string;
};

export const listCategories = async (league: string): Promise<string[]> => {
	const result = await getPool().query<{ category: string }>(
		`SELECT category
		 FROM (
		   SELECT base_category AS category
		   FROM markets
		   WHERE league = $1 AND base_category IS NOT NULL
		   UNION
		   SELECT quote_category
		   FROM markets
		   WHERE league = $1 AND quote_category IS NOT NULL
		 ) categories
		 ORDER BY category`,
		[league]
	);
	return result.rows.map((row) => row.category);
};

const VOLUME_WINDOW_SECONDS = 24 * 60 * 60;

export type TopPair = {
	fileKey: string;
	baseItem: string;
	quoteItem: string;
	baseCategory: string | null;
	quoteCategory: string | null;
	volume: number;
};

export const listTopPairsByCategory = async (league: string, category: string): Promise<TopPair[]> => {
	const result = await getPool().query<{
		file_key: string;
		base_item: string;
		quote_item: string;
		base_category: string | null;
		quote_category: string | null;
		volume: string | number;
	}>(
		`WITH league_end AS (
		   SELECT MAX(t.ts) AS end_ts
		   FROM markets m
		   JOIN market_ticks t ON t.market_id = m.id
		   WHERE m.league = $1
		 )
		 SELECT m.file_key,
		        m.base_item,
		        m.quote_item,
		        m.base_category,
		        m.quote_category,
		        COALESCE(SUM(t.volume_base), 0) AS volume
		 FROM markets m
		 CROSS JOIN league_end
		 LEFT JOIN market_ticks t
		   ON t.market_id = m.id
		  AND league_end.end_ts IS NOT NULL
		  AND t.ts >= league_end.end_ts - $3
		  AND t.ts <= league_end.end_ts
		 WHERE m.league = $1
		   AND (m.base_category = $2 OR m.quote_category = $2)
		 GROUP BY m.id, m.file_key, m.base_item, m.quote_item, m.base_category, m.quote_category
		 ORDER BY volume DESC, m.file_key
		 LIMIT 100`,
		[league, category, VOLUME_WINDOW_SECONDS]
	);

	return result.rows.map((row) => ({
		fileKey: row.file_key,
		baseItem: row.base_item,
		quoteItem: row.quote_item,
		baseCategory: row.base_category,
		quoteCategory: row.quote_category,
		volume: Number(row.volume)
	}));
};

export const listMarkets = async (league: string): Promise<MarketListEntry[]> => {
	const result = await getPool().query<{ file_key: string; base_item: string; quote_item: string }>(
		`SELECT file_key, base_item, quote_item
		 FROM markets
		 WHERE league = $1
		 ORDER BY file_key`,
		[league]
	);
	return result.rows.map((row) => ({
		fileKey: row.file_key,
		baseItem: row.base_item,
		quoteItem: row.quote_item
	}));
};

export const getMarketSeries = async (
	league: string,
	fileKey: string,
	start: number,
	end: number
): Promise<StoredMarket | null> => {
	const market = await getPool().query<{
		league: string;
		market_id: string;
		file_key: string;
		base_item: string;
		quote_item: string;
		id: number;
	}>(
		`SELECT id, league, market_id, file_key, base_item, quote_item
		 FROM markets
		 WHERE league = $1 AND file_key = $2`,
		[league, fileKey]
	);
	const row = market.rows[0];
	if (!row) return null;

	const ticks = await getPool().query<Record<string, number>>(
		`SELECT ts,
		        high_ratio_base, high_ratio_quote,
		        low_ratio_base, low_ratio_quote,
		        volume_base, volume_quote,
		        high_stock_base, high_stock_quote,
		        low_stock_base, low_stock_quote
		 FROM market_ticks
		 WHERE market_id = $1 AND ts BETWEEN $2 AND $3
		 ORDER BY ts`,
		[row.id, start, end]
	);

	return {
		league: row.league,
		marketId: row.market_id,
		fileKey: row.file_key,
		baseItem: row.base_item,
		quoteItem: row.quote_item,
		data: ticks.rows.map((tick) => toSeriesEntry(row.base_item, row.quote_item, tickFromRow(tick)))
	};
};

export const getLatestEntries = async (league: string): Promise<MarketSeriesEntry[]> => {
	const result = await getPool().query<{
		base_item: string;
		quote_item: string;
		ts: number;
		high_ratio_base: number;
		high_ratio_quote: number;
		low_ratio_base: number;
		low_ratio_quote: number;
		volume_base: number;
		volume_quote: number;
		high_stock_base: number;
		high_stock_quote: number;
		low_stock_base: number;
		low_stock_quote: number;
	}>(
		`SELECT DISTINCT ON (m.id)
		        m.base_item,
		        m.quote_item,
		        t.ts,
		        t.high_ratio_base, t.high_ratio_quote,
		        t.low_ratio_base, t.low_ratio_quote,
		        t.volume_base, t.volume_quote,
		        t.high_stock_base, t.high_stock_quote,
		        t.low_stock_base, t.low_stock_quote
		 FROM markets m
		 JOIN market_ticks t ON t.market_id = m.id
		 WHERE m.league = $1
		 ORDER BY m.id, t.ts DESC`,
		[league]
	);

	return result.rows.map((row) =>
		toSeriesEntry(row.base_item, row.quote_item, {
			ts: row.ts,
			highRatioBase: row.high_ratio_base,
			highRatioQuote: row.high_ratio_quote,
			lowRatioBase: row.low_ratio_base,
			lowRatioQuote: row.low_ratio_quote,
			volumeBase: row.volume_base,
			volumeQuote: row.volume_quote,
			highStockBase: row.high_stock_base,
			highStockQuote: row.high_stock_quote,
			lowStockBase: row.low_stock_base,
			lowStockQuote: row.low_stock_quote
		})
	);
};
