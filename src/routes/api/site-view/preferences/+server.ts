import { OPT_OUT_COOKIE } from '#lib/analytics/preferences.ts';
import { clearVisitorId } from '#lib/analytics/visitorCookie.server.ts';
import type { RequestHandler } from './$types';

const reply = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

export const POST: RequestHandler = ({ request, url, cookies }) => {
	if (request.headers.get('origin') !== url.origin) return reply(403);

	const choice = url.searchParams.get('optOut');
	if (choice !== '0' && choice !== '1') return reply(400);

	const secure = url.protocol === 'https:';
	if (choice === '1' || cookies.get(OPT_OUT_COOKIE) === '1') clearVisitorId(cookies, secure);

	if (choice === '1') {
		cookies.set(OPT_OUT_COOKIE, '1', {
			path: '/',
			httpOnly: false,
			sameSite: 'lax',
			secure,
			maxAge: 365 * 24 * 60 * 60
		});
	} else {
		cookies.delete(OPT_OUT_COOKIE, { path: '/', secure });
	}

	return reply(204);
};
