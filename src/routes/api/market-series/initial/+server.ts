import { serverCountsEnabled } from '$lib/analytics/config.server';
import { countChart } from '$lib/analytics/counts.server';
import { OPT_OUT_COOKIE } from '$lib/analytics/preferences';
import { parseMarketQuery, readSeries } from '$lib/chart/seriesApi.server';
import { findMarket } from '$lib/common/db/series';
import { itemLabel, loadItemNames } from '$lib/items';
import { metrics } from '@opentelemetry/api';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'no-store' };
const retryKeyFormat = /^[0-9a-f]{32}$/;
const chartViews = metrics.getMeter('poe-charts').createCounter('poe_charts.chart.views', {
	description: 'Initial chart API loads returning market data'
});

export const POST: RequestHandler = async ({ request, url, cookies }) => {
	if (request.headers.get('origin') !== url.origin) return new Response(null, { status: 403, headers });

	const retryKey = request.headers.get('x-chart-retry-key');
	const shouldCount =
		serverCountsEnabled() && cookies.get(OPT_OUT_COOKIE) === '1' && retryKey && retryKeyFormat.test(retryKey);

	if (url.searchParams.get('cached') === '1') {
		if (shouldCount) {
			const { realm, league, marketFileName } = parseMarketQuery(url);
			const market = await findMarket(realm, league, marketFileName);
			if (!market) return new Response(null, { status: 404, headers });
			await countChart(market.base_item, market.quote_item, retryKey);
		}
		return new Response(null, { status: 204, headers });
	}

	const result = await readSeries(url);
	if (result instanceof Response) {
		result.headers.set('cache-control', 'no-store');
		return result;
	}
	if (result.data.length > 0) {
		const [base, quote] = result.marketPair;
		const names = await loadItemNames(result.realm);
		chartViews.add(1, {
			realm: result.realm,
			league: result.league,
			base: itemLabel(names, base, result.realm),
			quote: itemLabel(names, quote, result.realm)
		});
		if (shouldCount) await countChart(base, quote, retryKey);
	}
	return json(result, { headers });
};
