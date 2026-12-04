import { command, getRequestEvent } from '$app/server';
import * as v from 'valibot';
import { OPT_OUT_COOKIE } from './preferences';
import { clearVisitorId } from './visitorCookie.server';

export const setAnalyticsOptOut = command(v.boolean(), (optOut) => {
	const { url, cookies } = getRequestEvent();
	const secure = url.protocol === 'https:';
	if (optOut || cookies.get(OPT_OUT_COOKIE) === '1') clearVisitorId(cookies, secure);

	if (optOut) {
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
});
