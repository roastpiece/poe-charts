import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '$lib/common/db/leagues';
import { listMarkets } from '$lib/common/db/series';
import { parseRealm, type Realm } from '$lib/common/realm';
import { itemKey, itemLabel, loadItemNames } from '$lib/items';
import { remember } from '$lib/responseCache';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

type MarketOption = {
	value: string;
	label: string;
};

type CurrencyOption = {
	key: string;
	path: string;
	label: string;
};

type MarketPairOption = {
	value: string;
	label: string;
	base: CurrencyOption;
	quote: CurrencyOption;
};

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
			label: leftName
		},
		quote: {
			key: itemKey(quotePath),
			path: quotePath,
			label: rightName
		}
	};
};

const toMarketOption = (pair: MarketPairOption): MarketOption => ({
	value: pair.value,
	label: pair.label
});

type LeagueMarketOptions = {
	marketFiles: string[];
	marketOptions: MarketOption[];
	marketPairs: MarketPairOption[];
};

const leagueMarketCache = new Map<string, Promise<LeagueMarketOptions>>();

const loadLeagueMarkets = (realm: Realm, league: string, latestTs: number | null): Promise<LeagueMarketOptions> =>
	remember(leagueMarketCache, `${realm}\0${league}\0${latestTs ?? ''}`, async () => {
		const markets = await listMarkets(realm, league);
		const names = await getBaseItemsByPathLower(realm);
		const pairs = markets.map((market) =>
			toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, names, realm)
		);
		return {
			marketFiles: markets.map((market) => market.fileKey),
			marketOptions: pairs.map(toMarketOption),
			marketPairs: pairs.toSorted((a, b) => a.label.localeCompare(b.label))
		};
	});

export const GET: RequestHandler = async ({ url }) => {
	const realm = parseRealm(url.searchParams.get('realm'));
	const leagueSummaries = await listLeagues(realm);
	const leagues = leagueSummaries.map((entry) => ({
		name: entry.league,
		latest: entry.latestTs,
		traded: entry.traded
	}));

	const requestedLeague = url.searchParams.get('league');
	const activeLeague =
		requestedLeague && leagues.some((entry) => entry.name === requestedLeague)
			? requestedLeague
			: pickDefaultLeague(activeLeagueSummaries(leagueSummaries));

	if (!activeLeague) {
		return json({ leagues: [], league: '', latest: null, marketFiles: [] });
	}

	const latest = leagueSummaries.find((entry) => entry.league === activeLeague)?.latestTs ?? null;
	const markets = await loadLeagueMarkets(realm, activeLeague, latest);

	return json({
		realm,
		leagues,
		league: activeLeague,
		latest,
		marketFiles: markets.marketFiles,
		marketOptions: markets.marketOptions,
		marketPairs: markets.marketPairs
	});
};
