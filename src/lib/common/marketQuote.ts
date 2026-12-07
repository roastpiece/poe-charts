export const CHAOS_ORB = 'Metadata/Items/Currency/CurrencyRerollRare';
export const DIVINE_ORB = 'Metadata/Items/Currency/CurrencyModValues';

export const preferredMarketQuote = (base: string, quote: string): string | undefined =>
	[CHAOS_ORB, DIVINE_ORB].find((item) => item === base || item === quote);
