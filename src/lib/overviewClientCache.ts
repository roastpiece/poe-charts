import type { OverviewInput, OverviewPageData } from './overviewPage.ts';

const STORAGE_KEY = 'poe-charts.overview.v2';
export const OVERVIEW_CACHE_TTL_MS = 60_000;

type Entry = {
	storedAt: number;
	data: OverviewPageData;
};

const activeRefreshes = new Map<string, { data: OverviewPageData }>();

export const overviewCacheKey = ({ realm, league, category, sort, item, page }: OverviewInput): string =>
	JSON.stringify([realm, league, category, sort, item, page]);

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
	const refreshed = activeRefreshes.get(key);
	if (refreshed) return refreshed.data;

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

export const withOverviewRefreshResult = async (
	key: string,
	data: OverviewPageData,
	reload: () => Promise<void>
): Promise<void> => {
	const result = { data };
	activeRefreshes.set(key, result);
	try {
		await reload();
	} finally {
		if (activeRefreshes.get(key) === result) activeRefreshes.delete(key);
	}
};
