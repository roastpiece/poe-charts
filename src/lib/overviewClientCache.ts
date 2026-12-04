import type { OverviewPageData } from './overviewPage';

const STORAGE_KEY = 'poe-charts.overview';
export const OVERVIEW_CACHE_TTL_MS = 60_000;

type Entry = {
	storedAt: number;
	data: OverviewPageData;
};

const cacheKeyPart = (url: URL, name: string): string => url.searchParams.get(name) ?? '';

export const overviewCacheKey = (url: URL): string =>
	['realm', 'league', 'category', 'sort', 'item', 'page']
		.map((name) => cacheKeyPart(url, name))
		.join('\0');

const readStore = (): Record<string, Entry> => {
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return {};
		const parsed = JSON.parse(raw) as Record<string, Entry>;
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
};

const writeStore = (store: Record<string, Entry>): void => {
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store));
	} catch {
		return;
	}
};

export const readOverviewCache = (key: string, now = Date.now()): OverviewPageData | null => {
	const entry = readStore()[key];
	if (!entry || typeof entry.storedAt !== 'number' || now - entry.storedAt > OVERVIEW_CACHE_TTL_MS) return null;
	return entry.data ?? null;
};

export const writeOverviewCache = (key: string, data: OverviewPageData, now = Date.now()): void => {
	const store = readStore();
	for (const storedKey of Object.keys(store)) {
		const entry = store[storedKey];
		if (!entry || now - entry.storedAt > OVERVIEW_CACHE_TTL_MS) delete store[storedKey];
	}
	store[key] = { storedAt: now, data };
	writeStore(store);
};

export const deleteOverviewCache = (key: string): void => {
	const store = readStore();
	delete store[key];
	writeStore(store);
};
