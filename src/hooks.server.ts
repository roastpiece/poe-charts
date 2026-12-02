import { serverCountsEnabled } from '$lib/analytics/config.server';
import { countOverview } from '$lib/analytics/counts.server';
import { OPT_OUT_COOKIE } from '$lib/analytics/preferences';
import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	if (
		serverCountsEnabled() &&
		event.route.id === '/' &&
		event.request.method === 'GET' &&
		response.headers.get('content-type')?.startsWith('text/html')
	) {
		response.headers.set('cache-control', 'private, no-store');
		if (response.ok && event.cookies.get(OPT_OUT_COOKIE) === '1') await countOverview();
	}
	return response;
};
