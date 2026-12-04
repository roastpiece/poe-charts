import { loadOverview } from '#lib/overviewData.ts';
import { metrics } from '@opentelemetry/api';
import type { RequestHandler } from './$types';

const overviewViews = metrics.getMeter('poe-charts').createCounter('poe_charts.overview.views', {
	description: 'Successful market overview API loads'
});

export const GET: RequestHandler = async ({ url }) => {
	const data = await loadOverview(url);
	overviewViews.add(1, { realm: data.realm, league: data.league });
	return Response.json(data, {
		headers: { 'cache-control': 'private, max-age=60' }
	});
};
