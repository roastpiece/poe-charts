import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { serverCountsEnabled } from '#lib/analytics/config.server.ts';
import { countOverview } from '#lib/analytics/counts.server.ts';
import { OPT_OUT_COOKIE } from '#lib/analytics/preferences.ts';
import { warmServerCaches } from '#lib/serverCache.server.ts';

export const init: ServerInit = async () => {
	try {
		await warmServerCaches();
	} catch (error) {
		console.error('Failed to warm server caches', error);
	}
};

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
