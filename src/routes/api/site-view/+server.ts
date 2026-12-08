import { isIP } from 'node:net';
import { getMatomoConfig } from '#lib/analytics/config.server.ts';
import { isRealm } from '#lib/common/realm.ts';
import { OPT_OUT_COOKIE } from '#lib/analytics/preferences.ts';
import { clearVisitorId, readOrCreateVisitorId } from '#lib/analytics/visitorCookie.server.ts';
import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import type { RequestHandler } from './$types';
import { createLogger } from '#lib/common/logger.ts';

const log = createLogger('matomo');

const tracer = trace.getTracer('poe-charts');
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

function upstreamErrorType(error: unknown): string {
	if (!(error instanceof Error)) return 'network_error';
	if (error.name === 'TimeoutError') return 'timeout';
	for (const source of [error, error.cause]) {
		if (!source || typeof source !== 'object' || !('code' in source)) continue;
		const { code } = source;
		if (typeof code === 'string' && code.length <= 40 && /^(?:E[A-Z_0-9]+|UND_ERR_[A-Z_0-9]+)$/.test(code)) return code;
	}
	return 'network_error';
}

function upstreamHeaders(request: Request, getClientAddress: () => string): Headers {
	const userAgent = request.headers.get('user-agent')?.trim();
	const acceptLanguage = request.headers.get('accept-language');
	const headers = new Headers({
		'user-agent': userAgent && userAgent.length <= 1024 ? userAgent : 'PoE Charts'
	});

	if (acceptLanguage !== null) headers.set('accept-language', acceptLanguage);

	// Enable forwarding only when the adapter is configured to resolve a trusted proxy header.
	if (!Bun.env.ADDRESS_HEADER?.trim()) return headers;
	try {
		const address = getClientAddress();
		if (isIP(address)) headers.set('x-forwarded-for', address);
	} catch {
		// A missing header or insufficient proxy hops leaves the client IP unknown.
	}
	return headers;
}

async function forwardView(endpoint: URL, body: URLSearchParams, headers: Headers): Promise<void> {
	await tracer.startActiveSpan('POST matomo.php', {
		kind: SpanKind.CLIENT,
		attributes: {
			'http.request.method': 'POST',
			'server.address': endpoint.hostname,
			'matomo.client_ip_forwarded': headers.has('x-forwarded-for')
		}
	}, async (span) => {
		try {
			propagation.inject(context.active(), headers, {
				set: (carrier, key, value) => carrier.set(key, value)
			});
			const upstream = await globalThis.fetch(endpoint, {
				method: 'POST',
				headers,
				body,
				redirect: 'manual',
				signal: AbortSignal.timeout(2000)
			});
			span.setAttribute('http.response.status_code', upstream.status);
			void upstream.body?.cancel().catch(() => {});
			if (upstream.status !== 204) {
				span.setAttribute('error.type', String(upstream.status));
				span.setStatus({ code: SpanStatusCode.ERROR });
				log.warn('matomo.unexpected_status', 'Unexpected Matomo tracking response', { status: upstream.status });
			}
		} catch (error) {
			const errorType = upstreamErrorType(error);
			span.setAttribute('error.type', errorType);
			span.setStatus({ code: SpanStatusCode.ERROR });
			log.warn('matomo.request_failed', 'Matomo tracking request failed', { errorType });
		} finally {
			span.end();
		}
	});
}

export const POST: RequestHandler = async ({ request, url, cookies, getClientAddress }) => {
	if (request.headers.get('origin') !== url.origin) return reply(403);
	const secure = url.protocol === 'https:';
	if (cookies.get(OPT_OUT_COOKIE) === '1') {
		clearVisitorId(cookies, secure);
		trace.getActiveSpan()?.addEvent('matomo.skipped', { reason: 'opt_out' });
		return reply();
	}
	const config = getMatomoConfig(request.headers);
	if (!config) {
		trace.getActiveSpan()?.addEvent('matomo.skipped', { reason: 'disabled' });
		return reply();
	}

	const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	if (contentType !== 'application/x-www-form-urlencoded') return reply(415);

	const form = await readForm(request);
	const reportedUrl = form?.get('url');
	if (!reportedUrl) return reply(400);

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
		send_image: '0',
		url: canonical.href,
		action_name: title,
		_id: readOrCreateVisitorId(cookies, secure)
	});

	const realm = form?.get('realm');
	const league = form?.get('league')?.trim();
	if (config.realmDimension && realm && isRealm(realm)) body.set(config.realmDimension, realm);
	if (config.leagueDimension && league && league.length <= 255 && !/\p{Cc}/u.test(league)) {
		body.set(config.leagueDimension, league);
	}

	await forwardView(config.endpoint, body, upstreamHeaders(request, getClientAddress));
	return reply();
};
