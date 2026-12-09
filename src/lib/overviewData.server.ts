import categoryList from '../../data/Categories.md?raw';
import { categoryNames, sortByCategoryList } from '#lib/categoryOrder.ts';
import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '#lib/common/db/leagues.ts';
import {
	OVERVIEW_PAGE_SIZE,
	listCategories,
	listLeagueItems,
	listPairSparklines,
	listTopPairsByCategory,
	type OverviewSort
} from '#lib/common/db/overview.ts';
import { DIVINE_ORB } from '#lib/common/marketQuote.ts';
import { parseRealm, type Realm } from '#lib/common/realm.ts';
import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath } from '#lib/items.ts';
import type { OverviewInput, OverviewPageData, OverviewPairRow } from '#lib/overviewPage.ts';
import { cachedOverviewItems, cachedOverviewPairs } from '#lib/serverCache.server.ts';

const overviewPage = (value: string | null): number => {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
};

const buildPairs = async (
	realm: Realm,
	league: string,
	category: string,
	sort: OverviewSort,
	item: string,
	page: number,
	endTs: number
): Promise<{ pairs: OverviewPairRow[]; total: number; page: number }> => {
	const top = await listTopPairsByCategory(realm, league, category, {
		sort,
		endTs,
		item: item || null,
		page,
		pageSize: OVERVIEW_PAGE_SIZE
	});
	const lastPage = top.total === 0 ? 1 : Math.ceil(top.total / OVERVIEW_PAGE_SIZE);
	const resolvedPage = Math.min(page, lastPage);
	const topPairs = top.pairs;
	const [names, items, sparklines] = await Promise.all([
		loadItemNames(realm),
		loadItemsByPath(realm),
		listPairSparklines(
			realm,
			league,
			topPairs.map((pair) => ({ fileKey: pair.fileKey, displayedBase: pair.baseItem })),
			endTs
		)
	]);

	return {
		total: top.total,
		page: resolvedPage,
		pairs: topPairs.map((pair, index) => {
			const params = new URLSearchParams({
				realm,
				league,
				base: itemKey(pair.storedBaseItem),
				quote: itemKey(pair.storedQuoteItem)
			});
			const sparkline = sparklines.get(pair.fileKey);
			const baseLabel = itemLabel(names, pair.baseItem, realm);
			const quoteLabel = itemLabel(names, pair.quoteItem, realm);
			return {
				rank: (resolvedPage - 1) * OVERVIEW_PAGE_SIZE + index + 1,
				label: `${baseLabel} / ${quoteLabel}`,
				baseLabel,
				baseIcon: itemIconUrl(items, pair.baseItem, realm),
				quoteLabel,
				quoteIcon: itemIconUrl(items, pair.quoteItem, realm),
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

export const loadOverview = async (input: OverviewInput): Promise<OverviewPageData> => {
	const realm = parseRealm(input.realm);
	const allLeagues = await listLeagues(realm);
	const leagueSummaries = activeLeagueSummaries(allLeagues);
	const leagues = leagueSummaries.map((entry) => entry.league);
	const requestedLeague = input.league;
	const requested = allLeagues.find((entry) => entry.league === requestedLeague);
	const league = requested?.league ?? pickDefaultLeague(leagueSummaries);
	if (requested && !leagues.includes(requested.league)) leagues.push(requested.league);

	const categoryOrder = categoryNames(categoryList, realm === 'poe2' ? 'POE 2' : 'POE 1');
	const categories = league
		? sortByCategoryList(await listCategories(realm, league), categoryOrder)
		: [];
	const requestedCategory = input.category;
	const category =
		requestedCategory == null
			? categories.includes('Currency')
				? 'Currency'
				: (categories[0] ?? '')
			: categories.includes(requestedCategory)
				? requestedCategory
				: '';

	const requestedSort = input.sort;
	const sort: OverviewSort = requestedSort === 'base' || requestedSort === 'quote' ? requestedSort : 'divine';
	const endTs = allLeagues.find((entry) => entry.league === league)?.latestTs ?? null;

	const [items, icons] = await Promise.all([
		league && endTs != null
			? cachedOverviewItems(realm, league, endTs, async () => {
					const [paths, names] = await Promise.all([listLeagueItems(realm, league), loadItemNames(realm)]);
					return paths
						.map((id) => ({ id, label: itemLabel(names, id, realm) }))
						.toSorted((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
				})
			: Promise.resolve([]),
		loadItemsByPath(realm)
	]);

	const requestedItem = input.item ?? '';
	const item = items.some((entry) => entry.id === requestedItem) ? requestedItem : '';
	const requestedPage = overviewPage(input.page);
	const built =
		league && endTs != null
			? await cachedOverviewPairs(realm, league, category, sort, item, requestedPage, endTs, () =>
					buildPairs(realm, league, category, sort, item, requestedPage, endTs)
				)
			: { pairs: [], total: 0, page: 1 };

	return {
		realm,
		leagues,
		league,
		categories,
		category,
		sort,
		item,
		items,
		page: built.page,
		pageSize: OVERVIEW_PAGE_SIZE,
		total: built.total,
		latestTs: endTs,
		divineIcon: itemIconUrl(icons, DIVINE_ORB, realm),
		pairs: built.pairs
	};
};
