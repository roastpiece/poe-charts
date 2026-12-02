import { getMatomoConfig, serverCountsEnabled } from '$lib/analytics/config.server';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({
	browserAnalyticsEnabled: getMatomoConfig() !== null,
	serverAnalyticsEnabled: serverCountsEnabled()
});
