import { browser } from '$app/env';
import { getOverview } from '#lib/overview.remote.ts';
import { overviewCacheKey, readOverviewCache, writeOverviewCache } from '#lib/overviewClientCache.ts';
import { readOverviewInput, type OverviewPageData } from '#lib/overviewPage.ts';
import { parseRealm } from '#lib/common/realm.ts';
import type { PageLoad } from './$types';

// The first browser load can consume the query result serialized by SSR.
let loadedInBrowser = false;

export const load: PageLoad = async ({ url, setHeaders, depends }) => {
	depends('market:overview');
	if (!browser) setHeaders({
		'cache-control': 'private, max-age=60',
		...(url.search ? { 'x-robots-tag': 'noindex' } : {})
	});

	const input = readOverviewInput(url);
	const key = overviewCacheKey(input);
	const previouslyLoaded = loadedInBrowser;
	if (browser) {
		loadedInBrowser = true;
		const cached = readOverviewCache(key);
		if (cached) return { ...cached, marketLoadError: false };
	}

	try {
		const query = getOverview(input);
		if (previouslyLoaded && (query.ready || query.error)) await query.refresh();
		const overview = await query;
		if (browser) writeOverviewCache(key, overview);
		return { ...overview, marketLoadError: false };
	} catch {
		const failed: OverviewPageData = {
			realm: parseRealm(input.realm),
			league: input.league ?? '',
			leagues: input.league ? [input.league] : [],
			category: input.category ?? '',
			categories: input.category ? [input.category] : [],
			sort: input.sort === 'base' || input.sort === 'quote' ? input.sort : 'divine',
			item: input.item ?? '',
			items: [],
			page: 1,
			pageSize: 50,
			total: 0,
			latestTs: null,
			snapshotRevision: null,
			divineIcon: null,
			pairs: []
		};
		return { ...failed, marketLoadError: true };
	}
};
