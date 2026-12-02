import { getMatomoConfig } from '$lib/analytics/config.server';
import { OPT_OUT_COOKIE } from '$lib/analytics/preferences';
import type { RequestHandler } from './$types';

const MAX_BODY_BYTES = 4096;
const PAIR_KEY = /^[\p{L}\p{N}_ .()'&+-]{1,256}$/u;

const reply = (status = 204) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

async function readForm(request: Request): Promise<URLSearchParams | null> {
	if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES || !request.body) return null;

	const reader = request.body.getReader();
	const decoder = new TextDecoder();
	let bytes = 0;
	let body = '';
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return new URLSearchParams(body + decoder.decode());
			bytes += value.byteLength;
			if (bytes > MAX_BODY_BYTES) {
				void reader.cancel().catch(() => {});
				return null;
			}
			body += decoder.decode(value, { stream: true });
		}
	} catch {
		return null;
	} finally {
		reader.releaseLock();
	}
}

export const POST: RequestHandler = async ({ request, url, cookies }) => {
	if (request.headers.get('origin') !== url.origin) return reply(403);
	const config = getMatomoConfig();
	if (!config || cookies.get(OPT_OUT_COOKIE) === '1') return reply();

	const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	if (contentType !== 'application/x-www-form-urlencoded') return reply(415);

	const form = await readForm(request);
	const visitorId = form?.get('_id');
	const reportedUrl = form?.get('url');
	if (!visitorId || !/^[a-f0-9]{16}$/.test(visitorId) || !reportedUrl) return reply(400);

	let reported: URL;
	try {
		reported = new URL(reportedUrl);
	} catch {
		return reply(400);
	}
	if (reported.origin !== url.origin) return reply(400);

	const canonical = new URL('/', url.origin);
	let title = 'Market Overview';
	if (reported.pathname === '/chart') {
		const base = reported.searchParams.get('base');
		const quote = reported.searchParams.get('quote');
		if (!base || !quote || !PAIR_KEY.test(base) || !PAIR_KEY.test(quote)) return reply(400);
		canonical.pathname = '/chart';
		canonical.search = new URLSearchParams({ base, quote }).toString();
		title = 'Currency Chart';
	} else if (reported.pathname !== '/') {
		return reply(400);
	}

	const body = new URLSearchParams({
		idsite: config.siteId,
		rec: '1',
		apiv: '1',
		url: canonical.href,
		action_name: title,
		_id: visitorId
	});

	try {
		const upstream = await globalThis.fetch(config.endpoint, {
			method: 'POST',
			body,
			redirect: 'error',
			signal: AbortSignal.timeout(2000)
		});
		void upstream.body?.cancel().catch(() => {});
		if (!upstream.ok) console.warn('Matomo tracking request rejected', upstream.status);
	} catch {
		console.warn('Matomo tracking request failed');
	}
	return reply();
};
