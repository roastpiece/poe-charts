import type { OverviewSort } from '#lib/common/db/overview.ts';
import { REALMS, type Realm } from '#lib/common/realm.ts';
import type { OverviewItemOption, OverviewPairRow } from '#lib/overviewPage.ts';
import { createLogger } from '#lib/common/logger.ts';

const log = createLogger('cache');

const MAX_ENTRIES = 200;

type Entry<T> = {
	expiresAt: number;
	value: Promise<T>;
};

export type OverviewPairs = {
	pairs: OverviewPairRow[];
	total: number;
	page: number;
	lastPage: number;
};

const remember = <T>(
	cache: Map<string, Entry<T>>,
	key: string,
	ttlMs: number | null,
	load: () => Promise<T>
): Promise<T> => {
	const now = Date.now();
	const hit = cache.get(key);
	if (hit && hit.expiresAt > now) return hit.value;

	const value = load().then(
		(result) => result,
		(error: unknown) => {
			if (cache.get(key)?.value === value) cache.delete(key);
			throw error;
		}
	);
	cache.delete(key);
	cache.set(key, { expiresAt: ttlMs == null ? Number.POSITIVE_INFINITY : now + ttlMs, value });
	while (cache.size > MAX_ENTRIES) {
		const oldest = cache.keys().next().value;
		if (oldest == null || oldest === key) break;
		cache.delete(oldest);
	}
	return value;
};

const overviewItemCache = new Map<string, Entry<OverviewItemOption[]>>();
const overviewPairCache = new Map<string, Entry<OverviewPairs>>();
const overviewLastPageCache = new Map<string, Entry<number>>();

export const cachedOverviewItems = (
	realm: Realm,
	league: string,
	version: string,
	load: () => Promise<OverviewItemOption[]>
): Promise<OverviewItemOption[]> => remember(overviewItemCache, `${realm}\0${league}\0${version}`, null, load);

export const cachedOverviewPairs = async (
	realm: Realm,
	league: string,
	category: string,
	sort: OverviewSort,
	item: string,
	requestedPage: number,
	version: string,
	load: (page: number) => Promise<OverviewPairs>
): Promise<OverviewPairs> => {
	const scope = `${realm}\0${league}\0${category}\0${sort}\0${item}\0${version}`;
	const pageKey = (page: number) => `${scope}\0${page}`;
	const lastPage = await remember(overviewLastPageCache, scope, null, async () => {
		// Share the first load while the page count for this snapshot is unknown.
		const result = await load(requestedPage);
		await remember(overviewPairCache, pageKey(result.page), null, async () => result);
		return result.lastPage;
	});
	const page = Math.min(requestedPage, lastPage);
	return remember(overviewPairCache, pageKey(page), null, () => load(page));
};

/** Fill the default overview for each realm. */
export const warmServerCaches = async (): Promise<void> => {
	const { loadOverview } = await import('#lib/overviewData.server.ts');

	await Promise.all(
		REALMS.map(async (realm) => {
			const started = Date.now();
			const overview = await loadOverview({
				realm,
				league: null,
				category: null,
				sort: null,
				item: null,
				page: null
			});
			log.info('cache.warmed', 'Warmed server caches', {
				realm, league: overview.league || null, durationMs: Date.now() - started
			});
		})
	);
};
