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

const PERMANENT_LEAGUES = new Set(['standard', 'hardcore', 'ruthless', 'hardcore ruthless']);

const isPermanentLeague = (league: string): boolean => PERMANENT_LEAGUES.has(league.toLowerCase());

export type LeagueSummary = {
	league: string;
	latestTs: number | null;
	/** True when a tick inside the freshness window has traded volume. */
	traded: boolean;
};

/** How far a league's newest tick can sit behind the freshest tick before the overview drops it. */
export const STALE_LEAGUE_SECONDS = 24 * 60 * 60;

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

const freshestLeague = (leagues: LeagueSummary[]): LeagueSummary | null => {
	let best: LeagueSummary | null = null;
	for (const entry of leagues) {
		const ts = entry.latestTs ?? Number.NEGATIVE_INFINITY;
		const bestTs = best?.latestTs ?? Number.NEGATIVE_INFINITY;
		if (!best || ts > bestTs) best = entry;
	}
	return best;
};

export const activeLeagueSummaries = (
	leagues: LeagueSummary[],
	nowSeconds = Math.floor(Date.now() / 1000)
): LeagueSummary[] => {
	const newest = leagues.reduce((max, entry) => Math.max(max, entry.latestTs ?? 0), 0);
	const frontier = Math.min(nowSeconds, newest);
	const fresh = leagues.filter(
		(entry) =>
			entry.latestTs != null &&
			entry.traded &&
			frontier - entry.latestTs <= STALE_LEAGUE_SECONDS
	);
	const current = freshestLeague(fresh.filter((entry) => !isPermanentLeague(entry.league)));
	if (!current) return fresh.filter((entry) => isPermanentLeague(entry.league));

	const base = leagueVariant(current.league).base.toLowerCase();
	return fresh.filter(
		(entry) => isPermanentLeague(entry.league) || leagueVariant(entry.league).base.toLowerCase() === base
	);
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
	if (rows.length === 0) return;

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

	let latestTs = rows[0].ts;
	let lastTradedTs: number | null = null;
	for (const tick of rows) {
		if (tick.ts > latestTs) latestTs = tick.ts;
		if ((tick.volumeBase > 0 || tick.volumeQuote > 0) && (lastTradedTs == null || tick.ts > lastTradedTs)) {
			lastTradedTs = tick.ts;
		}
	}

	await client.query(
		`UPDATE markets
		 SET latest_ts = GREATEST(COALESCE(latest_ts, $2), $2),
		     last_traded_ts = CASE
		       WHEN $3::integer IS NULL THEN last_traded_ts
		       ELSE GREATEST(COALESCE(last_traded_ts, $3::integer), $3::integer)
		     END
		 WHERE id = $1`,
		[marketPk, latestTs, lastTradedTs]
	);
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
	const result = await getPool().query<{
		league: string;
		latest_ts: string | number | null;
		traded: boolean | null;
	}>(
		`WITH frontier AS (
		   SELECT MAX(latest_ts) AS newest FROM markets
		 )
		 SELECT m.league,
		        MAX(m.latest_ts) AS latest_ts,
		        COALESCE(BOOL_OR(m.last_traded_ts >= frontier.newest - $1::int), false) AS traded
		 FROM markets m
		 CROSS JOIN frontier
		 GROUP BY m.league, frontier.newest
		 ORDER BY latest_ts DESC NULLS LAST, m.league`,
		[STALE_LEAGUE_SECONDS]
	);
	const summaries = result.rows.map((row) => {
		const latestTs = row.latest_ts == null ? null : Number(row.latest_ts);
		return {
			league: row.league,
			latestTs: latestTs != null && Number.isFinite(latestTs) ? latestTs : null,
			traded: row.traded === true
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
const OVERVIEW_PAIR_LIMIT = 50;
const SPARKLINE_BUCKET_SECONDS = 30 * 60;

const CHAOS_ORB = 'Metadata/Items/Currency/CurrencyRerollRare';
const DIVINE_ORB = 'Metadata/Items/Currency/CurrencyModValues';

export type OverviewSort = 'base' | 'quote';

export type TopPair = {
	fileKey: string;
	storedBaseItem: string;
	storedQuoteItem: string;
	baseItem: string;
	quoteItem: string;
	baseVolume: number;
	quoteVolume: number;
	divineVolume: number | null;
};

export type SparklinePoint = {
	time: number;
	value: number;
};

export type PairSparkline = {
	points: SparklinePoint[];
	changePercent: number | null;
};

type RatioTick = {
	base_item: string;
	quote_item: string;
	high_ratio_base: number;
	high_ratio_quote: number;
	low_ratio_base: number;
	low_ratio_quote: number;
	ts: number;
};

const midpoint = (rates: number[]): number | null => {
	if (rates.length === 0) return null;
	const value = rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
	return Number.isFinite(value) && value > 0 ? value : null;
};

const quotePerBase = (tick: RatioTick): number | null => {
	const rates: number[] = [];
	if (tick.high_ratio_base > 0) rates.push(tick.high_ratio_quote / tick.high_ratio_base);
	if (tick.low_ratio_base > 0) rates.push(tick.low_ratio_quote / tick.low_ratio_base);
	return midpoint(rates);
};

/** How much `counter` one `item` costs, from a market stored in either direction. */
const priceInCounter = (tick: RatioTick, item: string, counter: string): number | null => {
	const rate = quotePerBase(tick);
	if (rate == null) return null;
	if (tick.base_item === item && tick.quote_item === counter) return rate;
	if (tick.quote_item === item && tick.base_item === counter) return 1 / rate;
	return null;
};

/** Quote currency paid per one displayed base item, using this pair's own ratio. */
const displayedQuotePerBase = (tick: RatioTick, displayedBase: string): number | null => {
	if (tick.base_item === displayedBase) return quotePerBase(tick);
	const rates: number[] = [];
	if (tick.high_ratio_quote > 0) rates.push(tick.high_ratio_base / tick.high_ratio_quote);
	if (tick.low_ratio_quote > 0) rates.push(tick.low_ratio_base / tick.low_ratio_quote);
	return midpoint(rates);
};

const latestCounterMarket = async (
	league: string,
	items: string[],
	counter: string
): Promise<Map<string, RatioTick>> => {
	const latest = new Map<string, RatioTick>();
	if (items.length === 0) return latest;

	const result = await getPool().query<RatioTick>(
		`SELECT m.base_item,
		        m.quote_item,
		        t.high_ratio_base,
		        t.high_ratio_quote,
		        t.low_ratio_base,
		        t.low_ratio_quote,
		        t.ts
		 FROM markets m
		 JOIN LATERAL (
		   SELECT high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote, ts
		   FROM market_ticks
		   WHERE market_id = m.id
		   ORDER BY ts DESC
		   LIMIT 1
		 ) t ON true
		 WHERE m.league = $1
		   AND (
		     (m.base_item = ANY($2::text[]) AND m.quote_item = $3)
		     OR (m.quote_item = ANY($2::text[]) AND m.base_item = $3)
		   )`,
		[league, items, counter]
	);

	for (const row of result.rows) {
		const item = row.base_item === counter ? row.quote_item : row.base_item;
		const current = latest.get(item);
		if (!current || row.ts > current.ts) latest.set(item, row);
	}
	return latest;
};

const latestPairTicks = async (league: string, fileKeys: string[]): Promise<Map<string, RatioTick>> => {
	const latest = new Map<string, RatioTick>();
	if (fileKeys.length === 0) return latest;

	const result = await getPool().query<RatioTick & { file_key: string }>(
		`SELECT m.file_key,
		        m.base_item,
		        m.quote_item,
		        t.high_ratio_base,
		        t.high_ratio_quote,
		        t.low_ratio_base,
		        t.low_ratio_quote,
		        t.ts
		 FROM markets m
		 JOIN LATERAL (
		   SELECT high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote, ts
		   FROM market_ticks
		   WHERE market_id = m.id
		     AND (high_ratio_base > 0 OR low_ratio_base > 0 OR high_ratio_quote > 0 OR low_ratio_quote > 0)
		   ORDER BY ts DESC
		   LIMIT 1
		 ) t ON true
		 WHERE m.league = $1 AND m.file_key = ANY($2::text[])`,
		[league, fileKeys]
	);
	for (const row of result.rows) latest.set(row.file_key, row);
	return latest;
};

const divinesPerItem = (
	item: string,
	divinesPerChaos: number | null,
	chaosMarkets: Map<string, RatioTick>,
	divineMarkets: Map<string, RatioTick>
): number | null => {
	if (item === DIVINE_ORB) return 1;
	if (item === CHAOS_ORB) return divinesPerChaos;

	const chaosMarket = chaosMarkets.get(item);
	const chaosPrice = chaosMarket ? priceInCounter(chaosMarket, item, CHAOS_ORB) : null;
	if (chaosPrice != null && divinesPerChaos != null) return chaosPrice * divinesPerChaos;

	const divineMarket = divineMarkets.get(item);
	return divineMarket ? priceInCounter(divineMarket, item, DIVINE_ORB) : null;
};

const divineVolumeForBase = (
	baseItem: string,
	baseVolume: number,
	quoteItem: string,
	quoteVolume: number,
	tick: RatioTick | undefined,
	divinesPerChaos: number | null,
	chaosMarkets: Map<string, RatioTick>,
	divineMarkets: Map<string, RatioTick>
): number | null => {
	if (quoteItem === CHAOS_ORB) {
		return divinesPerChaos == null ? null : quoteVolume * divinesPerChaos;
	}
	if (!tick) return null;
	const quotePerBaseItem = displayedQuotePerBase(tick, baseItem);
	const divinePerQuote = divinesPerItem(quoteItem, divinesPerChaos, chaosMarkets, divineMarkets);
	if (quotePerBaseItem == null || divinePerQuote == null) return null;
	return baseVolume * quotePerBaseItem * divinePerQuote;
};

export const listTopPairsByCategory = async (
	league: string,
	category: string,
	options: { quoteCategory?: string | null; sort: OverviewSort; endTs: number }
): Promise<TopPair[]> => {
	const quoteCategory = options.quoteCategory || null;
	const result = await getPool().query<{
		file_key: string;
		stored_base_item: string;
		stored_quote_item: string;
		base_item: string;
		quote_item: string;
		base_volume: string | number;
		quote_volume: string | number;
	}>(
		`WITH aggregated AS (
		   SELECT m.file_key,
		          m.base_item,
		          m.quote_item,
		          m.base_category,
		          COALESCE(vol.volume_base, 0) AS volume_base,
		          COALESCE(vol.volume_quote, 0) AS volume_quote
		   FROM markets m
		   JOIN LATERAL (
		     SELECT SUM(t.volume_base) AS volume_base,
		            SUM(t.volume_quote) AS volume_quote
		     FROM market_ticks t
		     WHERE t.market_id = m.id
		       AND t.ts >= $3::int - $4::int
		       AND t.ts <= $3::int
		   ) vol ON true
		   WHERE m.league = $1
		     AND (
		       (m.base_category = $2 AND ($5::text IS NULL OR m.quote_category = $5))
		       OR (m.quote_category = $2 AND ($5::text IS NULL OR m.base_category = $5))
		     )
		 ),
		 oriented AS (
		   SELECT file_key,
		          base_item AS stored_base_item,
		          quote_item AS stored_quote_item,
		          CASE WHEN base_category = $2 THEN base_item ELSE quote_item END AS base_item,
		          CASE WHEN base_category = $2 THEN quote_item ELSE base_item END AS quote_item,
		          CASE WHEN base_category = $2 THEN volume_base ELSE volume_quote END AS base_volume,
		          CASE WHEN base_category = $2 THEN volume_quote ELSE volume_base END AS quote_volume
		   FROM aggregated
		 )
		 SELECT file_key, stored_base_item, stored_quote_item, base_item, quote_item, base_volume, quote_volume
		 FROM oriented
		 ORDER BY CASE WHEN $6 = 'quote' THEN quote_volume ELSE base_volume END DESC, file_key
		 LIMIT $7::int`,
		[league, category, options.endTs, VOLUME_WINDOW_SECONDS, quoteCategory, options.sort, OVERVIEW_PAIR_LIMIT]
	);

	const rows = result.rows.map((row) => ({
		fileKey: row.file_key,
		storedBaseItem: row.stored_base_item,
		storedQuoteItem: row.stored_quote_item,
		baseItem: row.base_item,
		quoteItem: row.quote_item,
		baseVolume: Number(row.base_volume),
		quoteVolume: Number(row.quote_volume)
	}));

	const quoteItems = [
		...new Set(rows.map((row) => row.quoteItem).filter((item) => item !== CHAOS_ORB && item !== DIVINE_ORB))
	];
	const [pairTicks, chaosDivineMarkets, chaosMarkets, divineMarkets] = await Promise.all([
		latestPairTicks(league, rows.map((row) => row.fileKey)),
		latestCounterMarket(league, [CHAOS_ORB], DIVINE_ORB),
		latestCounterMarket(league, quoteItems, CHAOS_ORB),
		latestCounterMarket(league, quoteItems, DIVINE_ORB)
	]);
	const chaosDivine = chaosDivineMarkets.get(CHAOS_ORB) ?? null;
	const divinesPerChaos = chaosDivine ? priceInCounter(chaosDivine, CHAOS_ORB, DIVINE_ORB) : null;

	return rows.map((row) => ({
		fileKey: row.fileKey,
		storedBaseItem: row.storedBaseItem,
		storedQuoteItem: row.storedQuoteItem,
		baseItem: row.baseItem,
		quoteItem: row.quoteItem,
		baseVolume: row.baseVolume,
		quoteVolume: row.quoteVolume,
		divineVolume: divineVolumeForBase(
			row.baseItem,
			row.baseVolume,
			row.quoteItem,
			row.quoteVolume,
			pairTicks.get(row.fileKey),
			divinesPerChaos,
			chaosMarkets,
			divineMarkets
		)
	}));
};

type SparklineTickRow = {
	kind: string;
	file_key: string;
	base_item: string;
	displayed_base: string;
	ts: number;
	high_ratio_base: number;
	high_ratio_quote: number;
	low_ratio_base: number;
	low_ratio_quote: number;
};

const sparklinePrice = (row: SparklineTickRow): number | null => {
	return displayedQuotePerBase(
		{
			base_item: row.base_item,
			quote_item: '',
			high_ratio_base: Number(row.high_ratio_base),
			high_ratio_quote: Number(row.high_ratio_quote),
			low_ratio_base: Number(row.low_ratio_base),
			low_ratio_quote: Number(row.low_ratio_quote),
			ts: Number(row.ts)
		},
		row.displayed_base
	);
};

/** 30-minute closes for the same 24h window as overview volume, plus the window's first tick. */
export const listPairSparklines = async (
	league: string,
	pairs: Array<{ fileKey: string; displayedBase: string }>,
	endTs: number
): Promise<Map<string, PairSparkline>> => {
	const sparklines = new Map<string, PairSparkline>();
	if (pairs.length === 0) return sparklines;

	const result = await getPool().query<SparklineTickRow>(
		`WITH selected AS (
		   SELECT m.id, m.file_key, m.base_item, k.displayed_base
		   FROM unnest($2::text[], $3::text[]) AS k(file_key, displayed_base)
		   JOIN markets m ON m.league = $1 AND m.file_key = k.file_key
		 ),
		 windowed AS MATERIALIZED (
		   SELECT s.file_key,
		          s.base_item,
		          s.displayed_base,
		          t.ts,
		          t.high_ratio_base,
		          t.high_ratio_quote,
		          t.low_ratio_base,
		          t.low_ratio_quote
		   FROM selected s
		   JOIN market_ticks t ON t.market_id = s.id
		   WHERE t.ts >= $4::int - $5::int
		     AND t.ts <= $4::int
		     AND (t.high_ratio_base > 0 OR t.low_ratio_base > 0 OR t.high_ratio_quote > 0 OR t.low_ratio_quote > 0)
		 ),
		 bucketed AS (
		   SELECT DISTINCT ON (file_key, (ts / $6::int))
		          file_key, base_item, displayed_base, ts,
		          high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote
		   FROM windowed
		   ORDER BY file_key, (ts / $6::int), ts DESC
		 ),
		 first_ticks AS (
		   SELECT DISTINCT ON (file_key)
		          file_key, base_item, displayed_base, ts,
		          high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote
		   FROM windowed
		   ORDER BY file_key, ts ASC
		 )
		 SELECT 'bucket'::text AS kind, file_key, base_item, displayed_base, ts,
		        high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote
		 FROM bucketed
		 UNION ALL
		 SELECT 'first'::text AS kind, file_key, base_item, displayed_base, ts,
		        high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote
		 FROM first_ticks`,
		[
			league,
			pairs.map((pair) => pair.fileKey),
			pairs.map((pair) => pair.displayedBase),
			endTs,
			VOLUME_WINDOW_SECONDS,
			SPARKLINE_BUCKET_SECONDS
		]
	);

	const grouped = new Map<string, { first: SparklineTickRow | null; buckets: SparklineTickRow[] }>();
	for (const row of result.rows) {
		let group = grouped.get(row.file_key);
		if (!group) {
			group = { first: null, buckets: [] };
			grouped.set(row.file_key, group);
		}
		if (row.kind === 'first') group.first = row;
		else group.buckets.push(row);
	}

	for (const [fileKey, group] of grouped) {
		const points: SparklinePoint[] = [];
		const pushPoint = (row: SparklineTickRow) => {
			const value = sparklinePrice(row);
			if (value == null) return;
			const time = Number(row.ts);
			const previous = points.at(-1);
			if (previous && previous.time >= time) return;
			points.push({ time, value });
		};

		if (group.first) pushPoint(group.first);
		const firstTime = points[0]?.time ?? -1;
		const buckets = group.buckets.toSorted((a, b) => Number(a.ts) - Number(b.ts));
		for (const bucket of buckets) {
			if (Number(bucket.ts) <= firstTime) continue;
			pushPoint(bucket);
		}

		if (points.length < 2) {
			sparklines.set(fileKey, { points: [], changePercent: null });
			continue;
		}

		const open = points[0].value;
		const close = points[points.length - 1].value;
		sparklines.set(fileKey, {
			points,
			changePercent: ((close - open) / open) * 100
		});
	}

	return sparklines;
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
