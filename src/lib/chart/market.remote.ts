import { command, getRequestEvent, query } from '$app/server';
import { serverCountsEnabled } from '#lib/analytics/config.server.ts';
import { countChart } from '#lib/analytics/counts.server.ts';
import { OPT_OUT_COOKIE } from '#lib/analytics/preferences.ts';
import { findMarket, listPairHistory } from '#lib/common/db/series.ts';
import { itemLabel, loadItemNames } from '#lib/items.ts';
import { metrics } from '@opentelemetry/api';
import { error } from '@sveltejs/kit';
import { pairHistoryInput, cachedChartViewInput, initialMarketSeriesInput, marketOptionsInput, marketSeriesInput } from './marketInput';
import { loadMarketOptions } from './marketOptions.server';
import { readSeries } from './seriesApi.server';

const chartViews = metrics.getMeter('poe-charts').createCounter('poe_charts.chart.views', {
	description: 'Initial chart commands returning market data'
});

function canCountChart(): boolean {
	return serverCountsEnabled() && getRequestEvent().cookies.get(OPT_OUT_COOKIE) === '1';
}

export const getPairHistory = query(pairHistoryInput, listPairHistory);
export const getMarketOptions = query(marketOptionsInput, loadMarketOptions);
export const getMarketSeries = query(marketSeriesInput, readSeries);

export const loadInitialMarketSeries = command(initialMarketSeriesInput, async ({ retryKey, ...range }) => {
	const result = await readSeries(range);
	if (result.data.length > 0) {
		const [base, quote] = result.marketPair;
		const names = await loadItemNames(result.realm);
		chartViews.add(1, {
			realm: result.realm,
			league: result.league,
			base: itemLabel(names, base, result.realm),
			quote: itemLabel(names, quote, result.realm)
		});
		if (retryKey && canCountChart()) await countChart(base, quote, retryKey);
	}
	return result;
});

export const recordCachedChartView = command(cachedChartViewInput, async ({ realm, league, marketFile, retryKey }) => {
	if (!canCountChart()) return;
	const market = await findMarket(realm, league, marketFile);
	if (!market) error(404, 'Market data file not found for the provided league and market pair.');
	await countChart(market.base_item, market.quote_item, retryKey);
});
