import { defineEnvVars } from '@sveltejs/kit/env';

// Analytics is optional. The consumers validate configured values and supply defaults.
export const variables = defineEnvVars({
	MATOMO_URL: { schema: (input) => input },
	MATOMO_SITE_ID: { schema: (input) => input },
	MATOMO_REALM_DIMENSION_ID: { schema: (input) => input },
	MATOMO_LEAGUE_DIMENSION_ID: { schema: (input) => input },
	ANALYTICS_SERVER_COUNTS: { schema: (input) => input }
});
