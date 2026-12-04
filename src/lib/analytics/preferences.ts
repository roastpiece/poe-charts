export const OPT_OUT_COOKIE = 'poe_analytics_opt_out';
export const SITE_VIEW_ENDPOINT = '/api/site-view';

export const browserAnalyticsOptedOut = (): boolean =>
	document.cookie.split(';').some((cookie) => cookie.trim() === `${OPT_OUT_COOKIE}=1`);

export const randomHex = (bytes: number): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('');
