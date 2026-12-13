import type { PairHistory } from '../../chart/types.ts';
import type { MarketSeriesEntry } from '../interfaces.ts';
import { displayedMarketBase, marketQuoteRate } from '../marketQuote.ts';
import type { Realm } from '../realm.ts';
import { MAX_SERIES_TICKS } from '../seriesLimits.ts';
import { query } from './pool.ts';
import { tickFromRow, toSeriesEntry, type TickRowRecord } from './ticks.ts';

export type MarketListEntry = {
	fileKey: string;
	baseItem: string;
	quoteItem: string;
};

export type StoredMarket = {
	league: string;
	marketId: string;
	fileKey: string;
	baseItem: string;
	quoteItem: string;
	data: MarketSeriesEntry[];
};

export const listMarkets = async (realm: Realm, league: string): Promise<MarketListEntry[]> => {
	const result = await query<{ file_key: string; base_item: string; quote_item: string }>(
		`SELECT file_key, base_item, quote_item
		 FROM markets
		 WHERE realm = $1 AND league = $2
		 ORDER BY file_key`,
		[realm, league]
	);
	return result.map((row) => ({
		fileKey: row.file_key,
		baseItem: row.base_item,
		quoteItem: row.quote_item
	}));
};

export type MarketSeriesRead =
	| { ok: true; market: StoredMarket }
	| { ok: false; reason: 'missing' | 'too_dense' };

export const findMarket = async (realm: Realm, league: string, fileKey: string) => {
	const market = await query<{
		league: string;
		market_id: string;
		file_key: string;
		base_item: string;
		quote_item: string;
		id: number;
	}>(
		`SELECT id, league, market_id, file_key, base_item, quote_item
		 FROM markets
		 WHERE realm = $1 AND league = $2 AND file_key = $3`,
		[realm, league, fileKey]
	);
	return market[0];
};

export const getMarketSeries = async (
	realm: Realm,
	league: string,
	fileKey: string,
	start: number,
	end: number
): Promise<MarketSeriesRead> => {
	const row = await findMarket(realm, league, fileKey);
	if (!row) return { ok: false, reason: 'missing' };

	const ticks = await query<TickRowRecord>(
		`SELECT ts,
		        high_ratio_base, high_ratio_quote,
		        low_ratio_base, low_ratio_quote,
		        volume_base, volume_quote,
		        high_stock_base, high_stock_quote,
		        low_stock_base, low_stock_quote
		 FROM market_ticks
		 WHERE market_id = $1 AND ts BETWEEN $2::bigint AND $3::bigint
		 ORDER BY ts
		 LIMIT $4`,
		[row.id, start, end, MAX_SERIES_TICKS + 1]
	);
	if (ticks.length > MAX_SERIES_TICKS) return { ok: false, reason: 'too_dense' };

	return {
		ok: true,
		market: {
			league: row.league,
			marketId: row.market_id,
			fileKey: row.file_key,
			baseItem: row.base_item,
			quoteItem: row.quote_item,
			data: ticks.map((tick) => toSeriesEntry(row.base_item, row.quote_item, tickFromRow(tick)))
		}
	};
};

export const getLatestEntries = async (realm: Realm, league: string): Promise<MarketSeriesEntry[]> => {
	const result = await query<{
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
		`SELECT m.base_item,
		        m.quote_item,
		        t.ts,
		        t.high_ratio_base, t.high_ratio_quote,
		        t.low_ratio_base, t.low_ratio_quote,
		        t.volume_base, t.volume_quote,
		        t.high_stock_base, t.high_stock_quote,
		        t.low_stock_base, t.low_stock_quote
		 FROM markets m
		 JOIN market_ticks t ON t.market_id = m.id AND t.ts = m.latest_ts
		 WHERE m.realm = $1 AND m.league = $2`,
		[realm, league]
	);

	return result.map((row) => toSeriesEntry(row.base_item, row.quote_item, tickFromRow(row)));
};

export async function listPairHistory({ realm, base, quote }: { realm: Realm; base: string; quote: string }): Promise<PairHistory[]> {
	const result = await query<Omit<PairHistory, 'displayedBase'> & {
		base_item: string;
		quote_item: string;
		displayed_base_item: string | null;
		high_ratio_base: number | null;
		high_ratio_quote: number | null;
		low_ratio_base: number | null;
		low_ratio_quote: number | null;
	}>(
		`SELECT DISTINCT ON (m.league) m.league, m.file_key AS file,
		        (SELECT ts FROM market_ticks WHERE market_id = m.id ORDER BY ts LIMIT 1) AS first,
		        m.latest_ts AS last, m.base_item, m.quote_item, m.displayed_base_item,
		        m.high_ratio_base, m.high_ratio_quote, m.low_ratio_base, m.low_ratio_quote
		 FROM markets m
		 WHERE m.realm = $1 AND m.latest_ts IS NOT NULL
		   AND ((m.base_item = $2 AND m.quote_item = $3) OR (m.quote_item = $2 AND m.base_item = $3))
		 ORDER BY m.league, (m.base_item = $2) DESC, m.file_key`,
		[realm, base, quote]
	);
	return result.map((row) => ({
		league: row.league,
		file: row.file,
		first: row.first,
		last: row.last,
		displayedBase: row.displayed_base_item ?? displayedMarketBase(row.base_item, row.quote_item,
			marketQuoteRate(row.high_ratio_base, row.high_ratio_quote, row.low_ratio_base, row.low_ratio_quote))
	}));
}
