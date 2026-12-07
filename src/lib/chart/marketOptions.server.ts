import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '#lib/common/db/leagues.ts';
import { listMarkets } from '#lib/common/db/series.ts';
import type { Realm } from '#lib/common/realm.ts';
import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath, type ItemDescription } from '#lib/items.ts';
import { cachedLeagueMarkets, cachedMarketOptions } from '#lib/serverCache.server.ts';
import type { MarketOptions, MarketPairOption } from './types';

let emptyNames: Map<string, string> | null = null;

const namesByRealm = new Map<Realm, Map<string, string>>();

const getBaseItemsByPathLower = async (realm: Realm): Promise<Map<string, string>> => {
	const cached = namesByRealm.get(realm);
	if (cached) return cached;
	try {
		const names = await loadItemNames(realm);
		namesByRealm.set(realm, names);
		return names;
	} catch {
		emptyNames ??= new Map();
		namesByRealm.set(realm, emptyNames);
		return emptyNames;
	}
};

const toMarketPairOption = (
	fileKey: string,
	basePath: string,
	quotePath: string,
	names: Map<string, string>,
	items: Map<string, ItemDescription>,
	realm: Realm
): MarketPairOption => {
	const leftName = itemLabel(names, basePath, realm);
	const rightName = itemLabel(names, quotePath, realm);

	return {
		value: fileKey,
		label: `${leftName} / ${rightName}`,
		base: {
			key: itemKey(basePath),
			path: basePath,
			label: leftName,
			icon: itemIconUrl(items, basePath, realm)
		},
		quote: {
			key: itemKey(quotePath),
			path: quotePath,
			label: rightName,
			icon: itemIconUrl(items, quotePath, realm)
		}
	};
};

const loadLeagueMarkets = (realm: Realm, league: string, latestTs: number | null): Promise<MarketPairOption[]> =>
	cachedLeagueMarkets(realm, league, latestTs, async () => {
		const markets = await listMarkets(realm, league);
		const [names, items] = await Promise.all([getBaseItemsByPathLower(realm), loadItemsByPath(realm)]);
		const pairs = markets.map((market) =>
			toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, names, items, realm)
		);
		return pairs.toSorted((a, b) => a.label.localeCompare(b.label));
	});

const loadMarketOptionsUncached = async ({ realm, league: requestedLeague }: { realm: Realm; league?: string }): Promise<MarketOptions> => {
	const leagueSummaries = await listLeagues(realm);
	const leagues = leagueSummaries.map((entry) => ({
		name: entry.league,
		latest: entry.latestTs,
		traded: entry.traded
	}));

	const activeLeague =
		requestedLeague && leagues.some((entry) => entry.name === requestedLeague)
			? requestedLeague
			: pickDefaultLeague(activeLeagueSummaries(leagueSummaries));

	if (!activeLeague) {
		return { leagues: [], league: '', latest: null, marketPairs: [] };
	}

	const latest = leagueSummaries.find((entry) => entry.league === activeLeague)?.latestTs ?? null;
	const marketPairs = await loadLeagueMarkets(realm, activeLeague, latest);

	return {
		leagues,
		league: activeLeague,
		latest,
		marketPairs
	};
};

export const loadMarketOptions = ({ realm, league: requestedLeague }: { realm: Realm; league?: string }): Promise<MarketOptions> =>
	cachedMarketOptions(realm, requestedLeague, () => loadMarketOptionsUncached({ realm, league: requestedLeague }));
