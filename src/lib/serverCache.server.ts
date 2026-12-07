import type { MarketOptions, MarketPairOption } from '#lib/chart/types.ts';
import type { OverviewSort } from '#lib/common/db/overview.ts';
import { REALMS, type Realm } from '#lib/common/realm.ts';
import type { OverviewItemOption, OverviewPairRow } from '#lib/overviewPage.ts';

const MAX_ENTRIES = 200;
const MARKET_OPTIONS_TTL_MS = 60_000;

type Entry<T> = {
	expiresAt: number;
	value: Promise<T>;
};

type OverviewPairs = {
	pairs: OverviewPairRow[];
	total: number;
	page: number;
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
const leagueMarketCache = new Map<string, Entry<MarketPairOption[]>>();
const marketOptionsCache = new Map<string, Entry<MarketOptions>>();

export const cachedOverviewItems = (
	realm: Realm,
	league: string,
	endTs: number,
	load: () => Promise<OverviewItemOption[]>
): Promise<OverviewItemOption[]> => remember(overviewItemCache, `${realm}\0${league}\0${endTs}`, null, load);

export const cachedOverviewPairs = (
	realm: Realm,
	league: string,
	category: string,
	sort: OverviewSort,
	item: string,
	page: number,
	endTs: number,
	load: () => Promise<OverviewPairs>
): Promise<OverviewPairs> =>
	remember(
		overviewPairCache,
		`${realm}\0${league}\0${category}\0${sort}\0${item}\0${page}\0${endTs}`,
		null,
		load
	);

export const cachedLeagueMarkets = (
	realm: Realm,
	league: string,
	latestTs: number | null,
	load: () => Promise<MarketPairOption[]>
): Promise<MarketPairOption[]> =>
	remember(leagueMarketCache, `${realm}\0${league}\0${latestTs ?? ''}`, null, load);

export const cachedMarketOptions = (
	realm: Realm,
	league: string | undefined,
	load: () => Promise<MarketOptions>
): Promise<MarketOptions> => remember(marketOptionsCache, `${realm}\0${league ?? ''}`, MARKET_OPTIONS_TTL_MS, load);

/** Fill the default overview and chart options for each realm. */
export const warmServerCaches = async (): Promise<void> => {
	const [{ loadOverview }, { loadMarketOptions }] = await Promise.all([
		import('#lib/overviewData.server.ts'),
		import('#lib/chart/marketOptions.server.ts')
	]);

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
			await loadMarketOptions({ realm, league: overview.league || undefined });
			console.log(`${realm}: warmed caches (${overview.league || 'no league'}, ${Date.now() - started}ms)`);
		})
	);
};
