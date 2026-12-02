import { env } from '$env/dynamic/private';

export const getMatomoConfig = (): { endpoint: URL; siteId: string } | null => {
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
		return { endpoint, siteId };
	} catch {
		return null;
	}
};

export const serverCountsEnabled = (): boolean => env.ANALYTICS_SERVER_COUNTS === 'true';
