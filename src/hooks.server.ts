import { DATABASE_URL } from '$app/env/private';
import type { RequestEvent } from '@sveltejs/kit';
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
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
		logFailedResponse(event, response.status, started);
		return response;
	} catch (error) {
		failedRequests.set(event.request, started);
		throw error;
	}
};
