import type { Realm } from '#lib/common/realm.ts';
import type { IndicatorConfig, MarketIndicatorConfig, PairBookmark } from './types';
import { INDICATOR_SOURCES, INDICATOR_TYPES } from './constants';
import { indicatorNeedsLength } from './indicators';

export const PAIR_BOOKMARKS_STORAGE_KEY = 'poe-charts:pair-bookmarks';
export const PAIR_DRAWINGS_STORAGE_PREFIX = 'poe-charts:pair-drawings';
export const PAIR_INDICATORS_STORAGE_PREFIX = 'poe-charts:pair-indicators';
export const PAIR_MARKET_INDICATORS_STORAGE_PREFIX = 'poe-charts:pair-market-indicators';

export const getDrawingsStorageKey = (
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): string => {
	return `${PAIR_DRAWINGS_STORAGE_PREFIX}:${realm}:${leagueKey}:${baseKey}:${quoteKey}`;
};

export const getIndicatorsStorageKey = (
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): string => {
	return `${PAIR_INDICATORS_STORAGE_PREFIX}:${realm}:${leagueKey}:${baseKey}:${quoteKey}`;
};

export const getMarketIndicatorsStorageKey = (
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): string => `${PAIR_MARKET_INDICATORS_STORAGE_PREFIX}:${realm}:${leagueKey}:${baseKey}:${quoteKey}`;

const legacyDrawingsStorageKey = (leagueKey: string, baseKey: string, quoteKey: string): string => {
	return `${PAIR_DRAWINGS_STORAGE_PREFIX}:${leagueKey}:${baseKey}:${quoteKey}`;
};

const legacyIndicatorsStorageKey = (leagueKey: string, baseKey: string, quoteKey: string): string => {
	return `${PAIR_INDICATORS_STORAGE_PREFIX}:${leagueKey}:${baseKey}:${quoteKey}`;
};

export const readPairBookmarks = (storage: Storage): PairBookmark[] => {
	try {
		const stored = storage.getItem(PAIR_BOOKMARKS_STORAGE_KEY);
		if (!stored) return [];
		const parsed = JSON.parse(stored) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(
			(entry): entry is PairBookmark =>
				typeof entry === 'object' &&
				entry !== null &&
				typeof (entry as { baseKey?: unknown }).baseKey === 'string' &&
				typeof (entry as { quoteKey?: unknown }).quoteKey === 'string'
		);
	} catch {
		return [];
	}
};

export const writePairBookmarks = (storage: Storage, bookmarks: PairBookmark[]) => {
	storage.setItem(PAIR_BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
};

export const isPairBookmarked = (bookmarks: PairBookmark[], baseKey: string, quoteKey: string): boolean => {
	return bookmarks.some((entry) => entry.baseKey === baseKey && entry.quoteKey === quoteKey);
};

export const togglePairBookmarkList = (
	bookmarks: PairBookmark[],
	baseKey: string,
	quoteKey: string
): PairBookmark[] => {
	if (isPairBookmarked(bookmarks, baseKey, quoteKey)) {
		return bookmarks.filter((entry) => !(entry.baseKey === baseKey && entry.quoteKey === quoteKey));
	}

	return [...bookmarks, { baseKey, quoteKey }];
};

export const savePairDrawings = (
	storage: Storage,
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string,
	drawingsJson: string
) => {
	const storageKey = getDrawingsStorageKey(realm, leagueKey, baseKey, quoteKey);
	if (realm === 'pc') storage.removeItem(legacyDrawingsStorageKey(leagueKey, baseKey, quoteKey));
	let empty = true;
	try {
		const parsed = JSON.parse(drawingsJson) as unknown;
		empty = !Array.isArray(parsed) || parsed.length === 0;
	} catch {
		empty = true;
	}
	if (empty) {
		storage.removeItem(storageKey);
		return;
	}
	storage.setItem(storageKey, drawingsJson);
};

export const loadPairDrawings = (
	storage: Storage,
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): string | null => {
	const stored =
		storage.getItem(getDrawingsStorageKey(realm, leagueKey, baseKey, quoteKey)) ??
		(realm === 'pc' ? storage.getItem(legacyDrawingsStorageKey(leagueKey, baseKey, quoteKey)) : null);
	if (!stored) return null;
	try {
		const parsed = JSON.parse(stored) as unknown;
		if (!Array.isArray(parsed)) return null;
		return stored;
	} catch {
		return null;
	}
};

export const savePairIndicators = (
	storage: Storage,
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string,
	indicators: IndicatorConfig[]
) => {
	const storageKey = getIndicatorsStorageKey(realm, leagueKey, baseKey, quoteKey);
	if (realm === 'pc') storage.removeItem(legacyIndicatorsStorageKey(leagueKey, baseKey, quoteKey));
	if (indicators.length === 0) {
		storage.removeItem(storageKey);
		return;
	}
	storage.setItem(storageKey, JSON.stringify(indicators));
};

export const loadPairIndicatorsRaw = (
	storage: Storage,
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): unknown[] | null => {
	const stored =
		storage.getItem(getIndicatorsStorageKey(realm, leagueKey, baseKey, quoteKey)) ??
		(realm === 'pc' ? storage.getItem(legacyIndicatorsStorageKey(leagueKey, baseKey, quoteKey)) : null);
	if (!stored) return null;
	try {
		const parsed = JSON.parse(stored) as unknown;
		if (!Array.isArray(parsed)) return null;
		return parsed;
	} catch {
		return null;
	}
};

const normalizeIndicatorConfig = (entry: unknown): IndicatorConfig | null => {
	if (!entry || typeof entry !== 'object') return null;
	const record = entry as Partial<IndicatorConfig>;
	if (typeof record.id !== 'number' || !Number.isFinite(record.id)) return null;
	if (typeof record.type !== 'string') return null;
	if (typeof record.placement !== 'string') return null;
	if (typeof record.source !== 'string') return null;
	if (typeof record.compareSource !== 'string') return null;
	if (typeof record.length !== 'number' || !Number.isFinite(record.length)) return null;

	const validType = INDICATOR_TYPES.some((item) => item.value === record.type);
	const validPlacement = record.placement === 'overlay' || record.placement === 'pane';
	const validSource = INDICATOR_SOURCES.some((item) => item.value === record.source);
	const validCompareSource = INDICATOR_SOURCES.some((item) => item.value === record.compareSource);
	if (!validType || !validPlacement || !validSource || !validCompareSource) return null;

	return {
		id: Math.floor(record.id),
		type: record.type,
		placement: record.placement,
		source: record.source,
		compareSource: record.compareSource,
		length: Math.max(1, Math.floor(record.length))
	};
};

export const hydrateIndicatorConfigs = (entries: unknown[]): IndicatorConfig[] => {
	return entries
		.map((entry) => normalizeIndicatorConfig(entry))
		.filter((entry): entry is IndicatorConfig => entry !== null)
		.map((entry) => ({
			...entry,
			length: indicatorNeedsLength(entry.type) ? Math.max(1, entry.length) : 1
		}));
};

const MARKET_INDICATOR_TYPES = [
	'stock-range',
	'stock-activity',
	'depth-index',
	'turnover',
	'stock-imbalance'
] as const;

export const savePairMarketIndicators = (
	storage: Storage,
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string,
	indicators: MarketIndicatorConfig[]
) => {
	const key = getMarketIndicatorsStorageKey(realm, leagueKey, baseKey, quoteKey);
	if (indicators.length === 0) storage.removeItem(key);
	else storage.setItem(key, JSON.stringify(indicators));
};

export const loadPairMarketIndicators = (
	storage: Storage,
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): MarketIndicatorConfig[] => {
	try {
		const stored = storage.getItem(getMarketIndicatorsStorageKey(realm, leagueKey, baseKey, quoteKey));
		if (!stored) return [];
		const parsed = JSON.parse(stored) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.flatMap((entry): MarketIndicatorConfig[] => {
			if (!entry || typeof entry !== 'object') return [];
			const value = entry as Partial<MarketIndicatorConfig>;
			if (typeof value.id !== 'number' || !Number.isFinite(value.id)) return [];
			if (!MARKET_INDICATOR_TYPES.includes(value.type as (typeof MARKET_INDICATOR_TYPES)[number])) return [];
			if (value.currency !== 'base' && value.currency !== 'quote' && value.currency !== 'both') return [];
			const normalization = value.normalization === 'rolling-z-score' ? 'rolling-z-score' : 'raw';
			const smoothing = value.smoothing === 'rolling-median' ? 'rolling-median' : 'none';
			return [
				{
					id: Math.floor(value.id),
					type: value.type as MarketIndicatorConfig['type'],
					currency: value.currency,
					normalization,
					smoothing,
					length: Math.max(2, Math.floor(Number(value.length) || 24)),
					compareVolume: value.compareVolume === true
				}
			];
		});
	} catch {
		return [];
	}
};
