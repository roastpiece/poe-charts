import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '$lib/common/db/leagues';
import { listCategories, listPairSparklines, listTopPairsByCategory, type OverviewSort } from '$lib/common/db/overview';
import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath } from '$lib/items';
import type { OverviewPageData, OverviewPairRow } from '$lib/overviewPage';
import { remember } from '$lib/responseCache';

const pairCache = new Map<string, Promise<OverviewPairRow[]>>();

const buildPairs = async (
	league: string,
	category: string,
	quoteCategory: string,
	sort: OverviewSort,
	endTs: number
): Promise<OverviewPairRow[]> => {
	const topPairs = await listTopPairsByCategory(league, category, {
		quoteCategory: quoteCategory || null,
		sort,
		endTs
	});
	const [names, items, sparklines] = await Promise.all([
		loadItemNames(),
		loadItemsByPath(),
		listPairSparklines(
			league,
			topPairs.map((pair) => ({ fileKey: pair.fileKey, displayedBase: pair.baseItem })),
			endTs
		)
	]);

	return topPairs.map((pair, index) => {
		const params = new URLSearchParams({
			league,
			base: itemKey(pair.storedBaseItem),
			quote: itemKey(pair.storedQuoteItem)
		});
		const sparkline = sparklines.get(pair.fileKey);
		const baseLabel = itemLabel(names, pair.baseItem);
		const quoteLabel = itemLabel(names, pair.quoteItem);
		return {
			rank: index + 1,
			label: `${baseLabel} / ${quoteLabel}`,
			baseLabel,
			baseIcon: itemIconUrl(items, pair.baseItem),
			quoteLabel,
			quoteIcon: itemIconUrl(items, pair.quoteItem),
			baseVolume: pair.baseVolume,
			quoteVolume: pair.quoteVolume,
			divineVolume: pair.divineVolume,
			points: sparkline?.points ?? [],
			changePercent: sparkline?.changePercent ?? null,
			href: `/chart?${params.toString()}`
		};
	});
};

export const loadOverview = async (url: URL): Promise<OverviewPageData> => {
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

	const requestedSort = url.searchParams.get('sort');
	const sort: OverviewSort = requestedSort === 'base' || requestedSort === 'divine' ? requestedSort : 'quote';
	const endTs = leagueSummaries.find((entry) => entry.league === league)?.latestTs ?? null;

	const pairs =
		league && category && endTs != null
			? await remember(
					pairCache,
					`${league}\0${category}\0${quoteCategory}\0${sort}\0${endTs}`,
					() => buildPairs(league, category, quoteCategory, sort, endTs)
				)
			: [];

	return { leagues, league, categories, category, quoteCategory, sort, pairs };
};
