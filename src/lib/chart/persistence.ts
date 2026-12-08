import type { Realm } from '#lib/common/realm.ts';
import type { IndicatorConfig, MarketIndicatorConfig, PairBookmark } from './types';
import { configureMarket, configureTechnical, indicatorKey, isMarketIndicatorType, isTechnicalIndicatorType } from './indicatorSettings';

export const PAIR_BOOKMARKS_STORAGE_KEY = 'poe-charts:pair-bookmarks';
export const PAIR_DRAWINGS_STORAGE_PREFIX = 'poe-charts:pair-drawings';
export const CHART_LAYOUT_STORAGE_KEY = 'poe-charts:chart-layout';

export const getDrawingsStorageKey = (
	realm: Realm,
	leagueKey: string,
	baseKey: string,
	quoteKey: string
): string => `${PAIR_DRAWINGS_STORAGE_PREFIX}:${realm}:${leagueKey}:${baseKey}:${quoteKey}`;

const legacyDrawingsStorageKey = (leagueKey: string, baseKey: string, quoteKey: string): string => {
	return `${PAIR_DRAWINGS_STORAGE_PREFIX}:${leagueKey}:${baseKey}:${quoteKey}`;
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

export type ChartLayout = {
	technical: IndicatorConfig[];
	market: MarketIndicatorConfig[];
	paneSizes: Record<string, number>;
};

export const emptyChartLayout = (): ChartLayout => ({ technical: [], market: [], paneSizes: {} });

export function loadChartLayout(storage: Pick<Storage, 'getItem'>): ChartLayout {
	const layout = emptyChartLayout();
	try {
		const stored = storage.getItem(CHART_LAYOUT_STORAGE_KEY);
		if (!stored) return layout;
		const parsed = JSON.parse(stored) as Partial<ChartLayout> | null;
		const seen = new Set<string>();
		for (const [family, entries] of [['technical', parsed?.technical], ['market', parsed?.market]] as const) {
			if (!Array.isArray(entries)) continue;
			for (const entry of entries) {
				if (!entry || typeof entry !== 'object' || !Number.isSafeInteger(entry.id) || entry.id < 1) continue;
				const key = `${family}:${entry.id}`;
				if (seen.has(key)) continue;
				if (family === 'technical' && isTechnicalIndicatorType(entry.type)) {
					layout.technical.push(configureTechnical(entry.id, entry.type, entry));
				} else if (family === 'market' && isMarketIndicatorType(entry.type)) {
					layout.market.push(configureMarket(entry.id, entry.type, entry));
				} else continue;
				seen.add(key);
			}
		}
		const keys = ['price', 'volume', ...[...layout.technical, ...layout.market].map(indicatorKey)];
		for (const key of keys) {
			const size = parsed?.paneSizes?.[key];
			if (typeof size === 'number' && Number.isFinite(size) && size > 0) layout.paneSizes[key] = size;
		}
	} catch {
		return emptyChartLayout();
	}
	return layout;
}

export function saveChartLayout(storage: Pick<Storage, 'setItem'>, layout: ChartLayout) {
	try {
		storage.setItem(CHART_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
	} catch {
		// Keep the layout usable for this visit when browser storage is unavailable.
	}
}
