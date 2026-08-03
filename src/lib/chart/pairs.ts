import type {
	BaseSearchOption,
	CurrencyOption,
	MarketPairOption,
	PairBookmark,
	QuoteSearchOption
} from './types';
import { optionSearchText, uniqueByKey } from './utils';

export const getBookmarkedPairsForLeague = (
	bookmarks: PairBookmark[],
	marketPairs: MarketPairOption[]
): MarketPairOption[] => {
	if (bookmarks.length === 0) return [];
	return bookmarks
		.map((bookmark) =>
			marketPairs.find(
				(pair) => pair.base.key === bookmark.baseKey && pair.quote.key === bookmark.quoteKey
			) ?? null
		)
		.filter((pair): pair is MarketPairOption => pair !== null);
};

export const getQuoteOptionsFromPairs = (
	marketPairs: MarketPairOption[],
	baseKey: string
): CurrencyOption[] => {
	return uniqueByKey(
		marketPairs
			.filter((pair) => pair.base.key === baseKey)
			.map((pair) => pair.quote)
			.sort((a, b) => a.label.localeCompare(b.label))
	);
};

export const getReverseQuoteOptionsFromPairs = (
	marketPairs: MarketPairOption[],
	baseKey: string
): CurrencyOption[] => {
	return uniqueByKey(
		marketPairs
			.filter((pair) => pair.quote.key === baseKey)
			.map((pair) => pair.base)
			.sort((a, b) => a.label.localeCompare(b.label))
	);
};

export const getFilteredBaseCurrencyOptions = (
	baseCurrencyInput: string,
	baseCurrencyOptions: CurrencyOption[],
	marketPairs: MarketPairOption[]
): BaseSearchOption[] => {
	const query = baseCurrencyInput.trim().toLowerCase();
	if (!query) {
		return baseCurrencyOptions.slice(0, 120).map((option) => ({ option }));
	}

	const rankedOptions = new Map<string, BaseSearchOption>();

	for (const option of baseCurrencyOptions) {
		if (!optionSearchText(option).includes(query)) continue;
		rankedOptions.set(option.key, { option });
	}

	for (const pair of marketPairs) {
		if (!optionSearchText(pair.quote).includes(query)) continue;
		if (rankedOptions.has(pair.base.key)) continue;
		rankedOptions.set(pair.base.key, {
			option: pair.base,
			reverseQuoteLabel: pair.quote.label
		});
	}

	return Array.from(rankedOptions.values()).slice(0, 120);
};

export const getFilteredQuoteCurrencyOptions = (
	quoteCurrencyInput: string,
	quoteCurrencyOptions: CurrencyOption[],
	marketPairs: MarketPairOption[],
	baseCurrencyKey: string
): QuoteSearchOption[] => {
	const directOptions = quoteCurrencyOptions.map((option) => ({ option }));
	const reverseOptions = getReverseQuoteOptionsFromPairs(marketPairs, baseCurrencyKey).map((option) => ({
		option,
		reverseMatch: true
	}));

	const mergedOptions = new Map<string, QuoteSearchOption>();
	for (const entry of directOptions) {
		mergedOptions.set(entry.option.key, entry);
	}
	for (const entry of reverseOptions) {
		if (mergedOptions.has(entry.option.key)) continue;
		mergedOptions.set(entry.option.key, entry);
	}

	const allOptions = Array.from(mergedOptions.values());
	const query = quoteCurrencyInput.trim().toLowerCase();
	if (!query) return allOptions.slice(0, 120);
	return allOptions.filter((entry) => optionSearchText(entry.option).includes(query)).slice(0, 120);
};

export const resolveQuoteOptionFromInput = (
	input: string,
	options: QuoteSearchOption[]
): QuoteSearchOption | null => {
	const normalized = input.trim();
	if (!normalized) return null;

	const byKey = options.find((entry) => entry.option.key === normalized);
	if (byKey) return byKey;

	const bracketMatch = normalized.match(/\[([^\]]+)\]\s*$/);
	if (bracketMatch?.[1]) {
		const byBracketKey = options.find((entry) => entry.option.key === bracketMatch[1]);
		if (byBracketKey) return byBracketKey;
	}

	const byLabel = options.find((entry) => entry.option.label.toLowerCase() === normalized.toLowerCase());
	return byLabel ?? null;
};

export const syncPairSelectionState = (input: {
	marketPairs: MarketPairOption[];
	baseCurrencyKey: string;
	quoteCurrencyKey: string;
}): {
	baseCurrencyOptions: CurrencyOption[];
	quoteCurrencyOptions: CurrencyOption[];
	baseCurrencyKey: string;
	quoteCurrencyKey: string;
	marketFile: string;
} => {
	const { marketPairs } = input;
	if (marketPairs.length === 0) {
		return {
			baseCurrencyOptions: [],
			quoteCurrencyOptions: [],
			baseCurrencyKey: '',
			quoteCurrencyKey: '',
			marketFile: ''
		};
	}

	const baseCurrencyOptions = uniqueByKey(
		marketPairs.map((pair) => pair.base).sort((a, b) => a.label.localeCompare(b.label))
	);
	let nextBaseKey = input.baseCurrencyKey;
	let nextQuoteKey = input.quoteCurrencyKey;

	if (!baseCurrencyOptions.some((entry) => entry.key === nextBaseKey)) {
		nextBaseKey = baseCurrencyOptions[0]?.key ?? '';
	}

	let quoteCurrencyOptions = getQuoteOptionsFromPairs(marketPairs, nextBaseKey);
	if (!quoteCurrencyOptions.some((entry) => entry.key === nextQuoteKey)) {
		nextQuoteKey = quoteCurrencyOptions[0]?.key ?? '';
	}

	const selectedPair = marketPairs.find(
		(entry) => entry.base.key === nextBaseKey && entry.quote.key === nextQuoteKey
	);

	if (!selectedPair) {
		const firstForBase = marketPairs.find((entry) => entry.base.key === nextBaseKey) ?? marketPairs[0];
		nextBaseKey = firstForBase.base.key;
		nextQuoteKey = firstForBase.quote.key;
		quoteCurrencyOptions = getQuoteOptionsFromPairs(marketPairs, nextBaseKey);
		return {
			baseCurrencyOptions,
			quoteCurrencyOptions,
			baseCurrencyKey: nextBaseKey,
			quoteCurrencyKey: nextQuoteKey,
			marketFile: firstForBase.value
		};
	}

	return {
		baseCurrencyOptions,
		quoteCurrencyOptions,
		baseCurrencyKey: nextBaseKey,
		quoteCurrencyKey: nextQuoteKey,
		marketFile: selectedPair.value
	};
};
