import type { SQL } from 'bun';
import { CHAOS_ORB, DIVINE_ORB, preferredMarketQuote } from '../marketQuote.ts';
import type { Realm } from '../realm.ts';
import { query } from './pool.ts';

export const listCategories = async (realm: Realm, league: string): Promise<string[]> => {
	const result = await query<{ category: string }>(
		`SELECT category
		 FROM (
		   SELECT base_filter_category AS category
		   FROM markets
		   WHERE realm = $1 AND league = $2 AND base_filter_category IS NOT NULL
		   UNION
		   SELECT quote_filter_category
		   FROM markets
		   WHERE realm = $1 AND league = $2 AND quote_filter_category IS NOT NULL
		 ) categories
		 ORDER BY category`,
		[realm, league]
	);
	return result.map((row) => row.category);
};

const VOLUME_WINDOW_SECONDS = 24 * 60 * 60;
export const OVERVIEW_PAGE_SIZE = 50;
const SPARKLINE_BUCKET_SECONDS = 30 * 60;
/** Overview ticks are hourly. A jump longer than this is a missing sample. */
const SPARKLINE_GAP_SECONDS = 60 * 60;

export type OverviewSort = 'base' | 'quote' | 'divine';

export type OverviewPairPage = {
	pairs: Array<TopPair & { hasAlternates: boolean }>;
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
	counter: string,
	client?: SQL
): Promise<Map<string, RatioTick>> => {
	const latest = new Map<string, RatioTick>();
	if (items.length === 0) return latest;

	const result = await query<RatioTick>(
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
		[realm, league, items, counter],
		client
	);

	for (const row of result) {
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

export const listSidebarRates = async (realm: Realm, league: string, fileKeys: string[], client?: SQL) => {
	const rows = await query<RatioTick & { file_key: string; displayed_base_item: string | null }>(
		`SELECT file_key, base_item, quote_item, displayed_base_item, priced_ts AS ts,
		        high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote
		 FROM markets
		 WHERE realm = $1 AND league = $2 AND file_key = ANY($3::text[])`,
		[realm, league, fileKeys],
		client
	);
	return rows.map((row) => {
		const tick = row.ts == null ? undefined : row;
		const baseItem = row.displayed_base_item ??
			(shouldSwapStoredPair(row.base_item, row.quote_item, tick) ? row.quote_item : row.base_item);
		return { fileKey: row.file_key, baseItem, rate: tick ? displayedQuotePerBase(tick, baseItem) : null };
	});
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

const byFileKey = (a: { fileKey: string }, b: { fileKey: string }): number =>
	a.fileKey < b.fileKey ? -1 : Number(a.fileKey > b.fileKey);

type OverviewPairRow = {
	file_key: string;
	base_item: string;
	quote_item: string;
	base_filter_category: string | null;
	quote_filter_category: string | null;
	base_volume: string | number;
	quote_volume: string | number;
	high_ratio_base: number | null;
	high_ratio_quote: number | null;
	low_ratio_base: number | null;
	low_ratio_quote: number | null;
	priced_ts: number | null;
};

const PAIR_COLUMNS = `id, file_key, base_item, quote_item, base_filter_category, quote_filter_category,
		          high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote, priced_ts`;

const overviewPairsSql = (selected: string, endTsParam: string, windowParam: string): string =>
	`WITH selected AS (
	   ${selected}
	 ),
	 aggregated AS (
	   SELECT m.file_key,
	          m.base_item,
	          m.quote_item,
	          m.base_filter_category,
	          m.quote_filter_category,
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
	 SELECT file_key, base_item, quote_item, base_filter_category, quote_filter_category,
	        volume_base AS base_volume, volume_quote AS quote_volume,
	        high_ratio_base, high_ratio_quote, low_ratio_base, low_ratio_quote, priced_ts
	 FROM aggregated
	 WHERE volume_base > 0 OR volume_quote > 0`;

/** Distinct item paths that appear on either side of a market in this league. */
export const listLeagueItems = async (realm: Realm, league: string): Promise<string[]> => {
	const result = await query<{ item: string }>(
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
	return result.map((row) => row.item);
};

const pageSlice = <T>(rows: T[], page: number, pageSize: number): T[] => {
	const size = Math.max(1, pageSize);
	const requested = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
	const last = rows.length === 0 ? 1 : Math.ceil(rows.length / size);
	const offset = (Math.min(requested, last) - 1) * size;
	return rows.slice(offset, offset + size);
};

const loadOrientedPairs = async (
	realm: Realm,
	league: string,
	category: string,
	item: string | null,
	endTs: number,
	client?: SQL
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
			     AND base_filter_category = $3
			   UNION ALL
			   SELECT ${PAIR_COLUMNS}
			   FROM markets
			   WHERE realm = $1
			     AND league = $2
			     AND quote_filter_category = $3
			     AND base_filter_category IS DISTINCT FROM $3`
			: `SELECT ${PAIR_COLUMNS}
			   FROM markets
			   WHERE realm = $1
			     AND league = $2`;
	const params = item || category
		? [realm, league, item ?? category, endTs, VOLUME_WINDOW_SECONDS]
		: [realm, league, endTs, VOLUME_WINDOW_SECONDS];
	const endTsParam = `$${params.length - 1}`;
	const windowParam = `$${params.length}`;
	const result = await query<OverviewPairRow>(
		overviewPairsSql(selected, endTsParam, windowParam),
		params,
		client
	);

	return result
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
				baseCategory: row.base_filter_category,
				quoteCategory: row.quote_filter_category,
				baseVolume: Number(row.base_volume),
				quoteVolume: Number(row.quote_volume),
				tick
			});
		})
		.filter((pair) => item != null || matchesDisplayedCategory(pair, category));
};

const attachDivineVolumes = async (
	realm: Realm,
	league: string,
	pairs: StoredPair[],
	client?: SQL
): Promise<TopPair[]> => {
	if (pairs.length === 0) return [];
	const quoteItems = [
		...new Set(
			pairs
				.map((pair) => pair.quoteItem)
				.filter((quoteItem) => quoteItem !== CHAOS_ORB && quoteItem !== DIVINE_ORB)
		)
	];
	const [chaosDivineMarkets, chaosMarkets, divineMarkets] = await Promise.all([
		latestCounterMarket(realm, league, [CHAOS_ORB], DIVINE_ORB, client),
		latestCounterMarket(realm, league, quoteItems, CHAOS_ORB, client),
		latestCounterMarket(realm, league, quoteItems, DIVINE_ORB, client)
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
export const computeLeagueRankedPairs = async (
	realm: Realm,
	league: string,
	endTs: number,
	client: SQL
): Promise<TopPair[]> => {
	const oriented = await loadOrientedPairs(realm, league, '', null, endTs, client);
	return attachDivineVolumes(realm, league, oriented, client);
};

export const listLiveRelatedPairs = async (
	realm: Realm, league: string, baseItem: string, activeFile: string, sort: OverviewSort, endTs: number, client: SQL
): Promise<TopPair[]> => {
	const oriented = await loadOrientedPairs(realm, league, '', baseItem, endTs, client);
	const pairs = await attachDivineVolumes(realm, league, oriented.filter((pair) =>
		pair.baseItem === baseItem && pair.fileKey !== activeFile
	), client);
	const value = (pair: TopPair) => sort === 'base' ? pair.baseVolume
		: sort === 'quote' ? pair.quoteVolume : pair.divineVolume ?? -Infinity;
	return pairs.sort((a, b) => value(b) - value(a) || byFileKey(a, b));
};

/** Bootstrap the overview while the league is awaiting its first published snapshot. */
export const listTopPairsLive = async (
	realm: Realm,
	league: string,
	category: string,
	{ sort, endTs, item, page, pageSize }: {
		sort: OverviewSort;
		endTs: number;
		item: string;
		page: number;
		pageSize: number;
	}
): Promise<OverviewPairPage> => {
	const oriented = await loadOrientedPairs(realm, league, category, item || null, endTs);
	const firstPerBase = <Pair extends StoredPair | TopPair>(
		pairs: Pair[],
		value: (pair: Pair) => number
	): Pair[] => {
		const bases = new Set<string>();
		return pairs.toSorted((a, b) => value(b) - value(a) || byFileKey(a, b)).filter(({ baseItem }) => {
			if (bases.has(baseItem)) return false;
			bases.add(baseItem);
			return true;
		});
	};
	if (sort === 'divine') {
		const leaders = firstPerBase(await attachDivineVolumes(realm, league, oriented), (pair) => pair.divineVolume ?? -Infinity);
		return { total: leaders.length, pairs: pageSlice(leaders, page, pageSize).map((pair) => ({ ...pair, hasAlternates: false })) };
	}

	const leaders = firstPerBase(oriented, sort === 'quote' ? (pair) => pair.quoteVolume : (pair) => pair.baseVolume);
	const selected = await attachDivineVolumes(realm, league, pageSlice(leaders, page, pageSize));
	return { total: leaders.length, pairs: selected.map((pair) => ({ ...pair, hasAlternates: false })) };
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

	const result = await query<SparklineTickRow>(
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
	for (const row of result) {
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
