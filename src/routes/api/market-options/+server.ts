import { listLeagues, pickDefaultLeague } from '$lib/db/leagues';
import { listMarkets } from '$lib/db/series';
import { itemKey, itemLabel, loadItemNames } from '$lib/items';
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

export const GET: RequestHandler = async ({ url }) => {
	const leagueSummaries = await listLeagues();
	const leagues = leagueSummaries.map((entry) => ({
		name: entry.league,
		latest: entry.latestTs
	}));

	const requestedLeague = url.searchParams.get('league');
	const activeLeague =
		requestedLeague && leagues.some((entry) => entry.name === requestedLeague)
			? requestedLeague
			: pickDefaultLeague(leagueSummaries);

	if (!activeLeague) {
		return json({ leagues: [], league: '', latest: null, marketFiles: [] });
	}

	const latest = leagueSummaries.find((entry) => entry.league === activeLeague)?.latestTs ?? null;

	const markets = await listMarkets(activeLeague);
	const names = await getBaseItemsByPathLower();
	const pairs = markets.map((market) =>
		toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, names)
	);
	const marketFiles = markets.map((market) => market.fileKey);
	const marketOptions = pairs.map(toMarketOption);
	const marketPairs = pairs.toSorted((a, b) => a.label.localeCompare(b.label));

	return json({
		leagues,
		league: activeLeague,
		latest,
		marketFiles,
		marketOptions,
		marketPairs
	});
};
