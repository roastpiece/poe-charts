import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '$lib/common/db/leagues';
import { listMarkets } from '$lib/common/db/series';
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

const getBaseItemsByPathLower = async (): Promise<Map<string, string>> => {
	try {
		return await loadItemNames();
	} catch {
		emptyNames ??= new Map();
		return emptyNames;
	}
};

const toMarketPairOption = (
	fileKey: string,
	basePath: string,
	quotePath: string,
	names: Map<string, string>
): MarketPairOption => {
	const leftName = itemLabel(names, basePath);
	const rightName = itemLabel(names, quotePath);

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

const loadLeagueMarkets = (league: string, latestTs: number | null): Promise<LeagueMarketOptions> =>
	remember(leagueMarketCache, `${league}\0${latestTs ?? ''}`, async () => {
		const markets = await listMarkets(league);
		const names = await getBaseItemsByPathLower();
		const pairs = markets.map((market) =>
			toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, names)
		);
		return {
			marketFiles: markets.map((market) => market.fileKey),
			marketOptions: pairs.map(toMarketOption),
			marketPairs: pairs.toSorted((a, b) => a.label.localeCompare(b.label))
		};
	});

export const GET: RequestHandler = async ({ url }) => {
	const leagueSummaries = await listLeagues();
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
	const markets = await loadLeagueMarkets(activeLeague, latest);

	return json({
		leagues,
		league: activeLeague,
		latest,
		marketFiles: markets.marketFiles,
		marketOptions: markets.marketOptions,
		marketPairs: markets.marketPairs
	});
};
