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
const OVERVIEW_PAIR_LIMIT = 50;
const SPARKLINE_BUCKET_SECONDS = 30 * 60;
/** Overview ticks are hourly. A jump longer than this is a missing sample. */
const SPARKLINE_GAP_SECONDS = 60 * 60;

const CHAOS_ORB = 'Metadata/Items/Currency/CurrencyRerollRare';
const DIVINE_ORB = 'Metadata/Items/Currency/CurrencyModValues';

export type OverviewSort = 'base' | 'quote' | 'divine';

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

const latestPairTicks = async (
	realm: Realm,
	league: string,
	fileKeys: string[]
): Promise<Map<string, RatioTick>> => {
	const latest = new Map<string, RatioTick>();
	if (fileKeys.length === 0) return latest;

	const result = await getPool().query<RatioTick & { file_key: string }>(
		`SELECT file_key,
		        base_item,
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
		   AND file_key = ANY($3::text[])`,
		[realm, league, fileKeys]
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
	realm: Realm,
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
		`WITH selected AS (
		   SELECT id, file_key, base_item, quote_item, base_category
		   FROM markets
		   WHERE realm = $1
		     AND league = $2
		     AND base_category = $3
		     AND ($6::text IS NULL OR quote_category = $6)
		   UNION ALL
		   SELECT id, file_key, base_item, quote_item, base_category
		   FROM markets
		   WHERE realm = $1
		     AND league = $2
		     AND quote_category = $3
		     AND ($6::text IS NULL OR base_category = $6)
		     AND base_category IS DISTINCT FROM $3
		 ),
		 aggregated AS (
		   SELECT m.file_key,
		          m.base_item,
		          m.quote_item,
		          m.base_category,
		          COALESCE(vol.volume_base, 0) AS volume_base,
		          COALESCE(vol.volume_quote, 0) AS volume_quote
		   FROM selected m
		   JOIN LATERAL (
		     SELECT SUM(t.volume_base) AS volume_base,
		            SUM(t.volume_quote) AS volume_quote
		     FROM market_ticks t
		     WHERE t.market_id = m.id
		       AND t.ts >= $4::int - $5::int
		       AND t.ts <= $4::int
		   ) vol ON true
		 ),
		 oriented AS (
		   SELECT file_key,
		          base_item AS stored_base_item,
		          quote_item AS stored_quote_item,
		          CASE WHEN base_category = $3 THEN base_item ELSE quote_item END AS base_item,
		          CASE WHEN base_category = $3 THEN quote_item ELSE base_item END AS quote_item,
		          CASE WHEN base_category = $3 THEN volume_base ELSE volume_quote END AS base_volume,
		          CASE WHEN base_category = $3 THEN volume_quote ELSE volume_base END AS quote_volume
		   FROM aggregated
		 )
		 SELECT file_key, stored_base_item, stored_quote_item, base_item, quote_item, base_volume, quote_volume
		 FROM oriented
		 ORDER BY CASE WHEN $7 = 'quote' THEN quote_volume ELSE base_volume END DESC, file_key
		 LIMIT CASE WHEN $7 = 'divine' THEN NULL::int ELSE $8::int END`,
		[realm, league, category, options.endTs, VOLUME_WINDOW_SECONDS, quoteCategory, options.sort, OVERVIEW_PAIR_LIMIT]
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
		latestPairTicks(realm, league, rows.map((row) => row.fileKey)),
		latestCounterMarket(realm, league, [CHAOS_ORB], DIVINE_ORB),
		latestCounterMarket(realm, league, quoteItems, CHAOS_ORB),
		latestCounterMarket(realm, league, quoteItems, DIVINE_ORB)
	]);
	const chaosDivine = chaosDivineMarkets.get(CHAOS_ORB) ?? null;
	const divinesPerChaos = chaosDivine ? priceInCounter(chaosDivine, CHAOS_ORB, DIVINE_ORB) : null;

	const ranked = rows.map((row) => ({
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

	if (options.sort !== 'divine') return ranked;

	return ranked
		.toSorted((a, b) => {
			if (a.divineVolume == null && b.divineVolume == null) return a.fileKey.localeCompare(b.fileKey);
			if (a.divineVolume == null) return 1;
			if (b.divineVolume == null) return -1;
			if (a.divineVolume !== b.divineVolume) return b.divineVolume - a.divineVolume;
			return a.fileKey.localeCompare(b.fileKey);
		})
		.slice(0, OVERVIEW_PAIR_LIMIT);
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
			sparklines.set(fileKey, { points: [], changePercent: null });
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
