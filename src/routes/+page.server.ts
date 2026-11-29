import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '$lib/db/leagues';
import { listCategories, listPairSparklines, listTopPairsByCategory, type OverviewSort } from '$lib/db/overview';
import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath } from '$lib/items';
import type { PageServerLoad } from './$types';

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

	const requestedSort = url.searchParams.get('sort');
	const sort: OverviewSort = requestedSort === 'base' || requestedSort === 'divine' ? requestedSort : 'quote';
	const endTs = leagueSummaries.find((entry) => entry.league === league)?.latestTs ?? null;

	const topPairs =
		league && category && endTs != null
			? await listTopPairsByCategory(league, category, {
					quoteCategory: quoteCategory || null,
					sort,
					endTs
				})
			: [];
	const [names, items, sparklines] = await Promise.all([
		loadItemNames(),
		loadItemsByPath(),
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
		})
	};
};
