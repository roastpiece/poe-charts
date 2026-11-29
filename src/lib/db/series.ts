import type { MarketSeriesEntry } from '../interfaces.ts';
import { getPool } from './pool.ts';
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

	const ticks = await getPool().query<TickRowRecord>(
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

	return result.rows.map((row) => toSeriesEntry(row.base_item, row.quote_item, tickFromRow(row)));
};
