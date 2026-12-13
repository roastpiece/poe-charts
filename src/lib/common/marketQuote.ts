export const CHAOS_ORB = 'Metadata/Items/Currency/CurrencyRerollRare';
export const DIVINE_ORB = 'Metadata/Items/Currency/CurrencyModValues';

export const preferredMarketQuote = (base: string, quote: string): string | undefined =>
	[CHAOS_ORB, DIVINE_ORB].find((item) => item === base || item === quote);

export const displayedMarketBase = (base: string, quote: string, quotePerBase: number | null): string => {
	const preferred = preferredMarketQuote(base, quote);
	return (preferred ? preferred === base : quotePerBase != null && quotePerBase > 1) ? quote : base;
};

export const marketQuoteRate = (
	highBase: number | null, highQuote: number | null, lowBase: number | null, lowQuote: number | null
): number | null => {
	const high = highBase != null && highBase > 0 && highQuote != null ? highQuote / highBase : null;
	const low = lowBase != null && lowBase > 0 && lowQuote != null ? lowQuote / lowBase : null;
	const rate = high == null ? low : low == null ? high : (high + low) / 2;
	return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null;
};
