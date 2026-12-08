import type { Cookies } from '@sveltejs/kit';
import { SITE_VIEW_ENDPOINT } from './preferences.ts';

const VISITOR_COOKIE = 'poe_view_id';
const VISITOR_ID = /^[a-f0-9]{16}$/;
const VISITOR_MAX_AGE = 90 * 24 * 60 * 60;

export function readOrCreateVisitorId(cookies: Pick<Cookies, 'get' | 'set'>, secure: boolean): string {
	const existing = cookies.get(VISITOR_COOKIE);
	if (existing && VISITOR_ID.test(existing)) return existing;

	const id = crypto.getRandomValues(new Uint8Array(8)).toHex();
	cookies.set(VISITOR_COOKIE, id, {
		path: SITE_VIEW_ENDPOINT,
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: VISITOR_MAX_AGE
	});
	return id;
}

export function clearVisitorId(cookies: Pick<Cookies, 'delete'>, secure: boolean): void {
	// A request outside the tracker path does not carry the visitor cookie.
	cookies.delete(VISITOR_COOKIE, { path: SITE_VIEW_ENDPOINT, secure });
}
