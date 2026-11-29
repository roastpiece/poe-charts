import {
	listCategories,
	activeLeagueSummaries,
	listLeagues,
	listPairSparklines,
	listTopPairsByCategory,
	pickDefaultLeague,
	type OverviewSort
} from '$lib/db/markets';
import { getItemDescriptions, type ItemDescriptions } from '$lib/util/filter';
import type { PageServerLoad } from './$types';

let namesByPathLower: Map<string, string> | null = null;

const getNamesByPathLower = async (): Promise<Map<string, string>> => {
	if (namesByPathLower) return namesByPathLower;

	const descriptions = (await getItemDescriptions()) as ItemDescriptions;
	const mapped = new Map<string, string>();
	for (const [itemPath, item] of Object.entries(descriptions)) {
		if (item?.name) mapped.set(itemPath.toLowerCase(), item.name);
	}

	namesByPathLower = mapped;
	return mapped;
};

const itemLabel = (names: Map<string, string>, itemPath: string): string => {
	const name = names.get(itemPath.toLowerCase());
	if (name) return name;

	const slash = itemPath.lastIndexOf('/');
	if (slash === -1) return itemPath;
	return itemPath.slice(slash + 1);
};

const itemKey = (itemPath: string): string => itemPath.replaceAll('/', '_');

export const load: PageServerLoad = async ({ url }) => {
	const leagueSummaries = activeLeagueSummaries(await listLeagues());
	const leagues = leagueSummaries.map((entry) => entry.league);
	const requestedLeague = url.searchParams.get('league');
	const league =
		requestedLeague && leagues.includes(requestedLeague) ? requestedLeague : pickDefaultLeague(leagueSummaries);

	const categories = league ? await listCategories(league) : [];
	const requestedCategory = url.searchParams.get('category');
	const category =
		requestedCategory && categories.includes(requestedCategory)
			? requestedCategory
			: categories.includes('Currency')
				? 'Currency'
				: (categories[0] ?? '');

	const requestedQuoteCategory = url.searchParams.get('quoteCategory');
	const quoteCategory =
		requestedQuoteCategory && categories.includes(requestedQuoteCategory) ? requestedQuoteCategory : '';

	const sort: OverviewSort = url.searchParams.get('sort') === 'base' ? 'base' : 'quote';
	const endTs = leagueSummaries.find((entry) => entry.league === league)?.latestTs ?? null;

	const topPairs =
		league && category && endTs != null
			? await listTopPairsByCategory(league, category, {
					quoteCategory: quoteCategory || null,
					sort,
					endTs
				})
			: [];
	const [names, sparklines] = await Promise.all([
		getNamesByPathLower(),
		listPairSparklines(
			league,
			topPairs.map((pair) => ({ fileKey: pair.fileKey, displayedBase: pair.baseItem })),
			endTs ?? 0
		)
	]);

	return {
		leagues,
		league,
		categories,
		category,
		quoteCategory,
		sort,
		pairs: topPairs.map((pair, index) => {
			const params = new URLSearchParams({
				league,
				base: itemKey(pair.storedBaseItem),
				quote: itemKey(pair.storedQuoteItem)
			});
			const sparkline = sparklines.get(pair.fileKey);
			return {
				rank: index + 1,
				label: `${itemLabel(names, pair.baseItem)} / ${itemLabel(names, pair.quoteItem)}`,
				baseVolume: pair.baseVolume,
				quoteVolume: pair.quoteVolume,
				divineVolume: pair.divineVolume,
				points: sparkline?.points ?? [],
				changePercent: sparkline?.changePercent ?? null,
				href: `/chart?${params.toString()}`
			};
		})
	};
};
