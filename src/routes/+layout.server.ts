import { getMatomoConfig, serverCountsEnabled } from '#lib/analytics/config.server.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ request }) => ({
	browserAnalyticsEnabled: getMatomoConfig(request.headers) !== null,
	serverAnalyticsEnabled: serverCountsEnabled()
});
