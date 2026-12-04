import { browser } from '$app/environment';
import { overviewCacheKey, readOverviewCache, writeOverviewCache } from '$lib/overviewClientCache';
import type { OverviewPageData } from '$lib/overviewPage';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ url, fetch, setHeaders, depends }) => {
	depends('market:overview');
	if (!browser) setHeaders({ 'cache-control': 'private, max-age=60' });

	const key = overviewCacheKey(url);
	if (browser) {
		const cached = readOverviewCache(key);
		if (cached && 'latestTs' in cached && 'divineIcon' in cached && 'items' in cached && 'total' in cached) return cached;
	}

	const response = await fetch(`/api/overview${url.search}`, { cache: 'no-cache' });
	if (!response.ok) error(response.status, 'Failed to load overview');

	const data = (await response.json()) as OverviewPageData;
	if (browser) writeOverviewCache(key, data);
	return data;
};
