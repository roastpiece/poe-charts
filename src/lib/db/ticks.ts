import type { ExchangeMarket, MarketSeriesEntry } from '../interfaces.ts';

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

export type TickRowRecord = {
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
};

const amount = (record: Record<string, number> | undefined, key: string): number => {
	const value = record?.[key];
	if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
	return Math.trunc(value);
};

export const pairRecord = (base: string, quote: string, baseValue: number, quoteValue: number): Record<string, number> => {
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

export const tickFromRow = (row: TickRowRecord): TickRow => {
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
