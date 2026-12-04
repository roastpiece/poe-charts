import {
	MATOMO_URL,
	MATOMO_SITE_ID,
	MATOMO_REALM_DIMENSION_ID,
	MATOMO_LEAGUE_DIMENSION_ID,
	ANALYTICS_SERVER_COUNTS
} from '$app/env/private';

type MatomoConfig = {
	endpoint: URL;
	siteId: string;
	realmDimension?: string;
	leagueDimension?: string;
};

const dimensionKey = (rawId: string | undefined): string | undefined => {
	const id = rawId?.trim();
	return id && (/^[1-9]\d{0,2}$/).test(id) ? `dimension${id}` : undefined;
};

const validSiteId = (rawId: string | null | undefined): string | undefined => {
	const id = rawId?.trim();
	return id && (/^[1-9]\d*$/).test(id) && Number.isSafeInteger(Number(id)) ? id : undefined;
};

export const getMatomoConfig = (headers: Headers): MatomoConfig | null => {
	const value = MATOMO_URL?.trim();

	if (!value || !(/^https?:\/\//i).test(value)) return null;

	const siteId = validSiteId(headers.get('X-Matomo-Site-Id')) ?? validSiteId(MATOMO_SITE_ID);
	if (!siteId) return null;

	try {
		const endpoint = new URL(value);
		if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return null;
		if (!endpoint.pathname.endsWith('/matomo.php')) {
			endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/matomo.php`;
		}
		const realmDimension = dimensionKey(MATOMO_REALM_DIMENSION_ID);
		const leagueDimension = dimensionKey(MATOMO_LEAGUE_DIMENSION_ID);
		if (realmDimension === leagueDimension) return { endpoint, siteId };
		return { endpoint, siteId, realmDimension, leagueDimension };
	} catch {
		return null;
	}
};

export const serverCountsEnabled = (): boolean => ANALYTICS_SERVER_COUNTS === 'true';
