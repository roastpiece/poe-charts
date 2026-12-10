export const OPT_OUT_COOKIE = 'poe_analytics_opt_out';
export const SITE_VIEW_ENDPOINT = '/api/site-view';

export const browserAnalyticsOptedOut = (): boolean =>
	document.cookie.split(';').some((cookie) => cookie.trim() === `${OPT_OUT_COOKIE}=1`);
