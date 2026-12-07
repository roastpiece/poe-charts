import { CHAOS_ORB, DIVINE_ORB, preferredMarketQuote } from '../marketQuote.ts';
import type { Realm } from '../realm.ts';
import { getPool } from './pool.ts';

export const listCategories = async (realm: Realm, league: string): Promise<string[]> => {
	const result = await getPool().query<{ category: string }>(
		`SELECT category
		 FROM (
		   SELECT base_category AS category
		   FROM markets
		   WHERE realm = $1 AND league = $2 AND base_category IS NOT NULL
		   UNION
		   SELECT quote_category
		   FROM markets
		   WHERE realm = $1 AND league = $2 AND quote_category IS NOT NULL
		 ) categories
		 ORDER BY category`,
		[realm, league]
	);
	return result.rows.map((row) => row.category);
};

const VOLUME_WINDOW_SECONDS = 24 * 60 * 60;
export const OVERVIEW_PAGE_SIZE = 50;
const SPARKLINE_BUCKET_SECONDS = 30 * 60;
/** Overview ticks are hourly. A jump longer than this is a missing sample. */
const SPARKLINE_GAP_SECONDS = 60 * 60;

export type OverviewSort = 'base' | 'quote' | 'divine';

export type OverviewPairPage = {
	pairs: TopPair[];
	total: number;
};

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
	/** Missing when this bucket has no price. The chart treats that as a gap. */
	value?: number;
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
	realm: Realm,
	league: string,
	items: string[],
	counter: string
): Promise<Map<string, RatioTick>> => {
	const latest = new Map<string, RatioTick>();
	if (items.length === 0) return latest;

	const result = await getPool().query<RatioTick>(
		`SELECT base_item,
		        quote_item,
		        high_ratio_base,
		        high_ratio_quote,
		        low_ratio_base,
		        low_ratio_quote,
		        priced_ts AS ts
		 FROM markets
		 WHERE realm = $1
		   AND league = $2
		   AND priced_ts IS NOT NULL
		   AND (
		     (base_item = ANY($3::text[]) AND quote_item = $4)
		     OR (quote_item = ANY($3::text[]) AND base_item = $4)
		   )`,
		[realm, league, items, counter]
	);

	for (const row of result.rows) {
		const item = row.base_item === counter ? row.quote_item : row.base_item;
		const current = latest.get(item);
		if (!current || row.ts > current.ts) latest.set(item, row);
	}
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

type StoredPair = {
	fileKey: string;
	storedBaseItem: string;
	storedQuoteItem: string;
	baseItem: string;
	quoteItem: string;
	baseCategory: string | null;
	quoteCategory: string | null;
	baseVolume: number;
	quoteVolume: number;
	tick: RatioTick | undefined;
};

/**
 * Display orientation, in priority order:
 * 1. Chaos is the quote when it is in the pair.
 * 2. Divine is the quote when it is in the pair.
 * 3. Otherwise the quote is the more valuable item (one base buys less than one quote).
 * Returns true when the stored base and quote should be swapped.
 */
const shouldSwapStoredPair = (baseItem: string, quoteItem: string, tick: RatioTick | undefined): boolean => {
	const preferredQuote = preferredMarketQuote(baseItem, quoteItem);
	if (preferredQuote) return baseItem === preferredQuote;
	const rate = tick ? quotePerBase(tick) : null;
	return rate != null && rate > 1;
};

const orientStoredPair = (pair: StoredPair): StoredPair => {
	if (!shouldSwapStoredPair(pair.baseItem, pair.quoteItem, pair.tick)) return pair;
	return {
		...pair,
		baseItem: pair.quoteItem,
		quoteItem: pair.baseItem,
		baseCategory: pair.quoteCategory,
		quoteCategory: pair.baseCategory,
		baseVolume: pair.quoteVolume,
		quoteVolume: pair.baseVolume
	};
};

/** Keep pairs whose displayed base category matches the filter. An empty category matches every pair. */
const matchesDisplayedCategory = (pair: StoredPair, category: string): boolean => {
	if (!category) return true;
	return pair.baseCategory === category;
};

const byFileKey = (a: { fileKey: string }, b: { fileKey: string }): number => a.fileKey.localeCompare(b.fileKey);

type OverviewPairRow = {
	file_key: string;
	base_item: string;
	quote_item: string;
	base_category: string | null;
	quote_category: string | null;
	base_volume: string | number;
	quote_volume: string | number;
	high_ratio_base: number | null;
	high_ratio_quote: number | null;
	low_ratio_base: number | null;
	low_ratio_quote: number | null;
	priced_ts: number | null;
};

const PAIR_COLUMNS = `id, file_key, base_item, quote_item, base_category, quote_category,
		          high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote, priced_ts`;

const overviewPairsSql = (selected: string, endTsParam: string, windowParam: string): string =>
	`WITH selected AS (
	   ${selected}
	 ),
	 aggregated AS (
	   SELECT m.file_key,
	          m.base_item,
	          m.quote_item,
	          m.base_category,
	          m.quote_category,
	          m.high_ratio_base,
	          m.high_ratio_quote,
	          m.low_ratio_base,
	          m.low_ratio_quote,
	          m.priced_ts,
	          COALESCE(vol.volume_base, 0) AS volume_base,
	          COALESCE(vol.volume_quote, 0) AS volume_quote
	   FROM selected m
	   JOIN LATERAL (
	     SELECT SUM(t.volume_base) AS volume_base,
	            SUM(t.volume_quote) AS volume_quote
	     FROM market_ticks t
	     WHERE t.market_id = m.id
		   AND (t.volume_base > 0 OR t.volume_quote > 0)
	       AND t.ts >= ${endTsParam}::int - ${windowParam}::int
	       AND t.ts <= ${endTsParam}::int
	   ) vol ON true
	 )
	 SELECT file_key, base_item, quote_item, base_category, quote_category,
	        volume_base AS base_volume, volume_quote AS quote_volume,
	        high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote, priced_ts
	 FROM aggregated
	 WHERE volume_base > 0 OR volume_quote > 0`;

/** Distinct item paths that appear on either side of a market in this league. */
export const listLeagueItems = async (realm: Realm, league: string): Promise<string[]> => {
	const result = await getPool().query<{ item: string }>(
		`SELECT DISTINCT item
		 FROM (
		   SELECT base_item AS item
		   FROM markets
		   WHERE realm = $1 AND league = $2
		   UNION
		   SELECT quote_item
		   FROM markets
		   WHERE realm = $1 AND league = $2
		 ) items
		 ORDER BY item`,
		[realm, league]
	);
	return result.rows.map((row) => row.item);
};

const pageSlice = <T>(rows: T[], page: number, pageSize: number): T[] => {
	const size = Math.max(1, pageSize);
	const requested = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
	const last = rows.length === 0 ? 1 : Math.ceil(rows.length / size);
	const offset = (Math.min(requested, last) - 1) * size;
	return rows.slice(offset, offset + size);
};

type LeaderboardQuery = {
	sort: OverviewSort;
	endTs: number;
	item?: string | null;
	page: number;
	pageSize: number;
};

const STORED_SORT_COLUMN: Record<OverviewSort, string> = {
	base: 'volume_base_24h',
	quote: 'volume_quote_24h',
	divine: 'divine_volume_24h'
};

const loadOrientedPairs = async (
	realm: Realm,
	league: string,
	category: string,
	item: string | null,
	endTs: number
): Promise<StoredPair[]> => {
	const selected = item
		? `SELECT ${PAIR_COLUMNS}
		   FROM markets
		   WHERE realm = $1
		     AND league = $2
		     AND (base_item = $3 OR quote_item = $3)`
		: category
			? `SELECT ${PAIR_COLUMNS}
			   FROM markets
			   WHERE realm = $1
			     AND league = $2
			     AND base_category = $3
			   UNION ALL
			   SELECT ${PAIR_COLUMNS}
			   FROM markets
			   WHERE realm = $1
			     AND league = $2
			     AND quote_category = $3
			     AND base_category IS DISTINCT FROM $3`
			: `SELECT ${PAIR_COLUMNS}
			   FROM markets
			   WHERE realm = $1
			     AND league = $2`;
	const params = item || category
		? [realm, league, item ?? category, endTs, VOLUME_WINDOW_SECONDS]
		: [realm, league, endTs, VOLUME_WINDOW_SECONDS];
	const endTsParam = item || category ? '$4' : '$3';
	const windowParam = item || category ? '$5' : '$4';
	const result = await getPool().query<OverviewPairRow>(
		overviewPairsSql(selected, endTsParam, windowParam),
		params
	);

	return result.rows
		.map((row) => {
			const tick: RatioTick | undefined =
				row.priced_ts == null
					? undefined
					: {
							base_item: row.base_item,
							quote_item: row.quote_item,
							high_ratio_base: Number(row.high_ratio_base ?? 0),
							high_ratio_quote: Number(row.high_ratio_quote ?? 0),
							low_ratio_base: Number(row.low_ratio_base ?? 0),
							low_ratio_quote: Number(row.low_ratio_quote ?? 0),
							ts: Number(row.priced_ts)
						};
			return orientStoredPair({
				fileKey: row.file_key,
				storedBaseItem: row.base_item,
				storedQuoteItem: row.quote_item,
				baseItem: row.base_item,
				quoteItem: row.quote_item,
				baseCategory: row.base_category,
				quoteCategory: row.quote_category,
				baseVolume: Number(row.base_volume),
				quoteVolume: Number(row.quote_volume),
				tick
			});
		})
		.filter((pair) => item != null || matchesDisplayedCategory(pair, category));
};

const attachDivineVolumes = async (realm: Realm, league: string, pairs: StoredPair[]): Promise<TopPair[]> => {
	const quoteItems = [
		...new Set(
			pairs
				.map((pair) => pair.quoteItem)
				.filter((quoteItem) => quoteItem !== CHAOS_ORB && quoteItem !== DIVINE_ORB)
		)
	];
	const [chaosDivineMarkets, chaosMarkets, divineMarkets] = await Promise.all([
		latestCounterMarket(realm, league, [CHAOS_ORB], DIVINE_ORB),
		latestCounterMarket(realm, league, quoteItems, CHAOS_ORB),
		latestCounterMarket(realm, league, quoteItems, DIVINE_ORB)
	]);
	const chaosDivine = chaosDivineMarkets.get(CHAOS_ORB) ?? null;
	const divinesPerChaos = chaosDivine ? priceInCounter(chaosDivine, CHAOS_ORB, DIVINE_ORB) : null;

	return pairs.map((pair) => ({
		fileKey: pair.fileKey,
		storedBaseItem: pair.storedBaseItem,
		storedQuoteItem: pair.storedQuoteItem,
		baseItem: pair.baseItem,
		quoteItem: pair.quoteItem,
		baseVolume: pair.baseVolume,
		quoteVolume: pair.quoteVolume,
		divineVolume: divineVolumeForBase(
			pair.baseItem,
			pair.baseVolume,
			pair.quoteItem,
			pair.quoteVolume,
			pair.tick,
			divinesPerChaos,
			chaosMarkets,
			divineMarkets
		)
	}));
};

/** Every pair with 24h volume in the league, oriented and priced in divines. */
const computeLeagueRankedPairs = async (realm: Realm, league: string, endTs: number): Promise<TopPair[]> => {
	const oriented = await loadOrientedPairs(realm, league, '', null, endTs);
	return attachDivineVolumes(realm, league, oriented);
};

const leaderboardIsFresh = async (realm: Realm, league: string, endTs: number): Promise<boolean> => {
	const result = await getPool().query<{ stale: boolean }>(
		`SELECT EXISTS (
		   SELECT 1
		   FROM markets
		   WHERE realm = $1
		     AND league = $2
		     AND leaderboard_end_ts IS DISTINCT FROM $3::int
		 ) AS stale`,
		[realm, league, endTs]
	);
	return result.rows[0]?.stale !== true;
};

const listStoredTopPairs = async (
	realm: Realm,
	league: string,
	category: string,
	options: LeaderboardQuery
): Promise<OverviewPairPage> => {
	const item = options.item || null;
	const pageSize = Math.max(1, Math.floor(options.pageSize));
	const page = Number.isFinite(options.page) && options.page >= 1 ? Math.floor(options.page) : 1;
	const orderColumn = STORED_SORT_COLUMN[options.sort];
	const result = await getPool().query<{
		file_key: string | null;
		base_item: string | null;
		quote_item: string | null;
		displayed_base_item: string | null;
		displayed_quote_item: string | null;
		volume_base_24h: number | null;
		volume_quote_24h: number | null;
		divine_volume_24h: number | null;
		total: number;
	}>(
		`WITH filtered AS (
		   SELECT file_key,
		          base_item,
		          quote_item,
		          displayed_base_item,
		          displayed_quote_item,
		          volume_base_24h,
		          volume_quote_24h,
		          divine_volume_24h
		   FROM markets
		   WHERE realm = $1
		     AND league = $2
		     AND ($4::text IS NOT NULL OR $3 = '' OR displayed_base_category = $3)
		     AND ($4::text IS NULL OR base_item = $4 OR quote_item = $4)
		     AND (volume_base_24h > 0 OR volume_quote_24h > 0)
		 ),
		 bounds AS (
		   SELECT COUNT(*)::int AS total,
		          CASE
		            WHEN COUNT(*) = 0 THEN 0
		            ELSE (LEAST($5::int, CEIL(COUNT(*)::numeric / $6::int)::int) - 1) * $6::int
		          END AS offset_rows
		   FROM filtered
		 )
		 SELECT f.file_key,
		        f.base_item,
		        f.quote_item,
		        f.displayed_base_item,
		        f.displayed_quote_item,
		        f.volume_base_24h,
		        f.volume_quote_24h,
		        f.divine_volume_24h,
		        b.total
		 FROM bounds b
		 LEFT JOIN LATERAL (
		   SELECT *
		   FROM filtered
		   ORDER BY ${orderColumn} DESC NULLS LAST, file_key
		   LIMIT $6::int OFFSET b.offset_rows
		 ) f ON true`,
		[realm, league, category, item, page, pageSize]
	);

	const total = result.rows[0]?.total ?? 0;
	return {
		total,
		pairs: result.rows.flatMap((row) => {
			if (row.file_key == null || row.base_item == null || row.quote_item == null) return [];
			return [
				{
					fileKey: row.file_key,
					storedBaseItem: row.base_item,
					storedQuoteItem: row.quote_item,
					baseItem: row.displayed_base_item ?? row.base_item,
					quoteItem: row.displayed_quote_item ?? row.quote_item,
					baseVolume: Number(row.volume_base_24h ?? 0),
					quoteVolume: Number(row.volume_quote_24h ?? 0),
					divineVolume: row.divine_volume_24h == null ? null : Number(row.divine_volume_24h)
				}
			];
		})
	};
};

const listTopPairsLive = async (
	realm: Realm,
	league: string,
	category: string,
	options: LeaderboardQuery
): Promise<OverviewPairPage> => {
	const item = options.item || null;
	const oriented = await loadOrientedPairs(realm, league, category, item, options.endTs);
	const volumeOf = (pair: StoredPair): number => (options.sort === 'quote' ? pair.quoteVolume : pair.baseVolume);
	const byVolume = (a: StoredPair, b: StoredPair): number => volumeOf(b) - volumeOf(a) || byFileKey(a, b);
	const ordered = options.sort === 'divine' ? oriented : oriented.toSorted(byVolume);
	const candidates = options.sort === 'divine' ? ordered : pageSlice(ordered, options.page, options.pageSize);
	const ranked = await attachDivineVolumes(realm, league, candidates);
	if (options.sort !== 'divine') return { pairs: ranked, total: ordered.length };

	const byDivine = ranked.toSorted((a, b) => {
		if (a.divineVolume == null && b.divineVolume == null) return byFileKey(a, b);
		if (a.divineVolume == null) return 1;
		if (b.divineVolume == null) return -1;
		if (a.divineVolume !== b.divineVolume) return b.divineVolume - a.divineVolume;
		return byFileKey(a, b);
	});
	return { pairs: pageSlice(byDivine, options.page, options.pageSize), total: byDivine.length };
};

export const listTopPairsByCategory = async (
	realm: Realm,
	league: string,
	category: string,
	options: LeaderboardQuery
): Promise<OverviewPairPage> => {
	if (await leaderboardIsFresh(realm, league, options.endTs)) {
		return listStoredTopPairs(realm, league, category, options);
	}
	return listTopPairsLive(realm, league, category, options);
};

const writeLeaderboard = async (
	realm: Realm,
	league: string,
	endTs: number,
	ranked: TopPair[]
): Promise<void> => {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		if (ranked.length === 0) {
			await client.query(
				`UPDATE markets
				 SET volume_base_24h = 0,
				     volume_quote_24h = 0,
				     divine_volume_24h = NULL,
				     displayed_base_item = NULL,
				     displayed_quote_item = NULL,
				     leaderboard_end_ts = $3::int
				 WHERE realm = $1 AND league = $2`,
				[realm, league, endTs]
			);
			await client.query('COMMIT');
			return;
		}

		await client.query(
			`UPDATE markets AS m
			 SET volume_base_24h = COALESCE(r.volume_base_24h, 0),
			     volume_quote_24h = COALESCE(r.volume_quote_24h, 0),
			     divine_volume_24h = r.divine_volume_24h,
			     displayed_base_item = r.displayed_base_item,
			     displayed_quote_item = r.displayed_quote_item,
			     leaderboard_end_ts = $3::int
			 FROM markets AS src
			 LEFT JOIN unnest(
			   $4::text[],
			   $5::bigint[],
			   $6::bigint[],
			   $7::double precision[],
			   $8::text[],
			   $9::text[]
			 ) AS r(
			   file_key,
			   volume_base_24h,
			   volume_quote_24h,
			   divine_volume_24h,
			   displayed_base_item,
			   displayed_quote_item
			 ) ON r.file_key = src.file_key
			 WHERE m.id = src.id
			   AND src.realm = $1
			   AND src.league = $2`,
			[
				realm,
				league,
				endTs,
				ranked.map((pair) => pair.fileKey),
				ranked.map((pair) => pair.baseVolume),
				ranked.map((pair) => pair.quoteVolume),
				ranked.map((pair) =>
					pair.divineVolume != null && Number.isFinite(pair.divineVolume) ? pair.divineVolume : null
				),
				ranked.map((pair) => pair.baseItem),
				ranked.map((pair) => pair.quoteItem)
			]
		);
		await client.query('COMMIT');
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
};

/** Stamp 24h displayed volume for every league in the realm whose latest tick moved. */
export const refreshLeaderboard = async (realm: Realm): Promise<void> => {
	const leagues = await getPool().query<{ league: string; latest_ts: string | number | null }>(
		`SELECT league, MAX(latest_ts) AS latest_ts
		 FROM markets
		 WHERE realm = $1
		 GROUP BY league`,
		[realm]
	);

	for (const row of leagues.rows) {
		const endTs = row.latest_ts == null ? null : Number(row.latest_ts);
		if (endTs == null || !Number.isFinite(endTs)) continue;
		if (await leaderboardIsFresh(realm, row.league, endTs)) continue;

		const ranked = await computeLeagueRankedPairs(realm, row.league, endTs);
		await writeLeaderboard(realm, row.league, endTs, ranked);
		console.log(`${realm}/${row.league}: refreshed leaderboard (${ranked.length} pairs)`);
	}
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

/** Whitespace where an hourly sample is missing, including an empty start or end of the 24h window. */
const fillSparklineGaps = (points: SparklinePoint[], endTs: number): SparklinePoint[] => {
	const windowStart = endTs - VOLUME_WINDOW_SECONDS;
	const series: SparklinePoint[] = [];

	const pushBetween = (left: number, right: number) => {
		for (let time = left + SPARKLINE_GAP_SECONDS; time < right; time += SPARKLINE_GAP_SECONDS) {
			series.push({ time });
		}
	};

	if (points[0].time - windowStart >= SPARKLINE_GAP_SECONDS) series.push({ time: windowStart });
	pushBetween(windowStart, points[0].time);
	series.push(points[0]);
	for (let index = 1; index < points.length; index += 1) {
		pushBetween(points[index - 1].time, points[index].time);
		series.push(points[index]);
	}
	const lastTime = points[points.length - 1].time;
	pushBetween(lastTime, endTs);
	if (endTs - lastTime >= SPARKLINE_GAP_SECONDS) series.push({ time: endTs });

	return series;
};

/** 30-minute closes for the same 24h window as overview volume, plus the window's first tick. */
export const listPairSparklines = async (
	realm: Realm,
	league: string,
	pairs: Array<{ fileKey: string; displayedBase: string }>,
	endTs: number
): Promise<Map<string, PairSparkline>> => {
	const sparklines = new Map<string, PairSparkline>();
	if (pairs.length === 0) return sparklines;

	const result = await getPool().query<SparklineTickRow>(
		`WITH selected AS (
		   SELECT m.id, m.file_key, m.base_item, k.displayed_base
		   FROM unnest($3::text[], $4::text[]) AS k(file_key, displayed_base)
		   JOIN markets m ON m.realm = $1 AND m.league = $2 AND m.file_key = k.file_key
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
		   WHERE t.ts >= $5::int - $6::int
		     AND t.ts <= $5::int
		     AND (t.high_ratio_base > 0 OR t.low_ratio_base > 0 OR t.high_ratio_quote > 0 OR t.low_ratio_quote > 0)
		 ),
		 bucketed AS (
		   SELECT DISTINCT ON (file_key, (ts / $7::int))
		          file_key, base_item, displayed_base, ts,
		          high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote
		   FROM windowed
		   ORDER BY file_key, (ts / $7::int), ts DESC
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
			realm,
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
			sparklines.set(fileKey, { points, changePercent: null });
			continue;
		}

		const open = points[0].value;
		const close = points[points.length - 1].value;
		if (open == null || close == null) {
			sparklines.set(fileKey, { points: [], changePercent: null });
			continue;
		}

		sparklines.set(fileKey, {
			points: fillSparklineGaps(points, endTs),
			changePercent: ((close - open) / open) * 100
		});
	}

	return sparklines;
};
