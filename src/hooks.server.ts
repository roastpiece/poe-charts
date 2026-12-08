import { DATABASE_URL } from '$app/env/private';
import type { RequestEvent } from '@sveltejs/kit';
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { serverCountsEnabled } from '#lib/analytics/config.server.ts';
import { countOverview } from '#lib/analytics/counts.server.ts';
import { OPT_OUT_COOKIE } from '#lib/analytics/preferences.ts';
import { configurePool } from '#lib/common/db/pool.ts';
import { warmServerCaches } from '#lib/serverCache.server.ts';
import { createLogger, errorFields } from '#lib/common/logger.ts';

const log = createLogger('server');
const failedRequests = new WeakMap<Request, number>();

function logFailedResponse(event: RequestEvent, status: number, started: number): void {
	if (status < 500 || event.isSubRequest) return;
	log.error('http.request.failed', 'Request returned a server error', {
		method: event.request.method,
		route: event.route.id,
		status,
		durationMs: Math.round(performance.now() - started)
	});
}

export const init: ServerInit = async () => {
	configurePool(DATABASE_URL);
	try {
		await warmServerCaches();
	} catch (error) {
		log.error('cache.warm_failed', 'Failed to warm server caches', errorFields(error));
	}
};

export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind === 'unknown') {
		log.error('http.request.error', 'Unexpected application error', {
			method: event.request.method,
			route: event.route.id,
			remote: event.isRemoteRequest,
			...errorFields(error)
		});
	}

	// SvelteKit can turn a thrown error into a response outside the handle hook.
	const started = failedRequests.get(event.request);
	if (started !== undefined) {
		failedRequests.delete(event.request);
		logFailedResponse(event, kind === 'unknown' ? 500 : error.status, started);
	}
};

export const handle: Handle = async ({ event, resolve }) => {
	const started = performance.now();
	try {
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
		logFailedResponse(event, response.status, started);
		return response;
	} catch (error) {
		failedRequests.set(event.request, started);
		throw error;
	}
};
