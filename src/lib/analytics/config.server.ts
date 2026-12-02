import { env } from '$env/dynamic/private';

type MatomoConfig = {
	endpoint: URL;
	siteId: string;
	realmDimension?: string;
	leagueDimension?: string;
};

const dimensionKey = (rawId: string | undefined): string | undefined => {
	const id = rawId?.trim();
	return id && /^[1-9]\d{0,2}$/.test(id) ? `dimension${id}` : undefined;
};

export const getMatomoConfig = (): MatomoConfig | null => {
	const value = env.MATOMO_URL?.trim();
	if (!value || !/^https?:\/\//i.test(value)) return null;

	try {
		const endpoint = new URL(value);
		if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return null;
		if (!endpoint.pathname.endsWith('/matomo.php')) {
			endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/matomo.php`;
		}
		const siteId = env.MATOMO_SITE_ID?.trim() || '1';
		if (!/^[1-9]\d*$/.test(siteId) || !Number.isSafeInteger(Number(siteId))) return null;
		const realmDimension = dimensionKey(env.MATOMO_REALM_DIMENSION_ID);
		const leagueDimension = dimensionKey(env.MATOMO_LEAGUE_DIMENSION_ID);
		if (realmDimension === leagueDimension) return { endpoint, siteId };
		return { endpoint, siteId, realmDimension, leagueDimension };
	} catch {
		return null;
	}
};

export const serverCountsEnabled = (): boolean => env.ANALYTICS_SERVER_COUNTS === 'true';
