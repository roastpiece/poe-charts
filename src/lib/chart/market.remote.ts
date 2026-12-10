import { command, query } from '$app/server';
import { listPairHistory } from '#lib/common/db/series.ts';
import { itemLabel, loadItemNames } from '#lib/items.ts';
import { metrics } from '@opentelemetry/api';
import { pairHistoryInput, marketSeriesInput } from './marketInput';
import { readSeries } from './seriesApi.server';

const chartViews = metrics.getMeter('poe-charts').createCounter('poe_charts.chart.views', {
	description: 'Initial chart commands returning market data'
});

export const getPairHistory = query(pairHistoryInput, listPairHistory);
export const getMarketSeries = query(marketSeriesInput, readSeries);

export const loadInitialMarketSeries = command(marketSeriesInput, async (range) => {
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
	}
	return result;
});
