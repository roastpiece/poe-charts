import { browser } from '$app/env';
import { getOverview } from '#lib/overview.remote.ts';
import { overviewCacheKey, readOverviewCache, writeOverviewCache } from '#lib/overviewClientCache.ts';
import { readOverviewInput } from '#lib/overviewPage.ts';
import type { PageLoad } from './$types';

// The first browser load can consume the query result serialized by SSR.
let loadedInBrowser = false;

export const load: PageLoad = async ({ url, setHeaders, depends }) => {
	depends('market:overview');
	if (!browser) setHeaders({ 'cache-control': 'private, max-age=60' });

	const input = readOverviewInput(url);
	const key = overviewCacheKey(input);
	const previouslyLoaded = loadedInBrowser;
	if (browser) {
		loadedInBrowser = true;
		const cached = readOverviewCache(key);
		if (cached) return cached;
	}

	const query = getOverview(input);
	if (previouslyLoaded && (query.ready || query.error)) await query.refresh();
	const overview = await query;
	if (browser) writeOverviewCache(key, overview);
	return overview;
};
