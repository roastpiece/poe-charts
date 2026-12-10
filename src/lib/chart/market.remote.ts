import { command, query } from '$app/server';
import { listPairHistory } from '#lib/common/db/series.ts';
import { listLiveRelatedPairs, listSidebarRates } from '#lib/common/db/overview.ts';
import { listSnapshotRelatedFiles } from '#lib/common/db/overviewSnapshot.ts';
import { getPool, query as dbQuery } from '#lib/common/db/pool.ts';
import { itemLabel, loadItemNames } from '#lib/items.ts';
import { metrics } from '@opentelemetry/api';
import { pairHistoryInput, marketSeriesInput, sidebarRatesInput, sidebarRelatedInput } from './marketInput';
import { readSeries } from './seriesApi.server';

const chartViews = metrics.getMeter('poe-charts').createCounter('poe_charts.chart.views', {
	description: 'Initial chart commands returning market data'
});

export const getPairHistory = query(pairHistoryInput, listPairHistory);
export const getMarketSeries = query(marketSeriesInput, readSeries);

export const getSidebarRates = query(sidebarRatesInput, ({ realm, league, fileKeys }) =>
	listSidebarRates(realm, league, fileKeys)
);

export const getSidebarRelated = query(sidebarRelatedInput, ({ realm, league, marketFile, sort }) =>
	getPool().begin('ISOLATION LEVEL REPEATABLE READ READ ONLY', async (client) => {
		const [active] = await listSidebarRates(realm, league, [marketFile], client);
		if (!active) return [];
		const [summary] = await dbQuery<{ published: boolean; latest_ts: number | null }>(
			`SELECT overview_revision IS NOT NULL AS published, latest_ts
			 FROM league_summary WHERE realm = $1 AND league = $2`,
			[realm, league],
			client
		);
		if (summary?.latest_ts == null) return [];
		const files = summary.published
			? await listSnapshotRelatedFiles(client, realm, league, active.baseItem, marketFile, sort)
			: (await listLiveRelatedPairs(realm, league, active.baseItem, marketFile, sort, summary.latest_ts, client))
				.map((pair) => pair.fileKey);
		if (!files.length) return [];
		const rates = await listSidebarRates(realm, league, files, client);
		const byFile = new Map(rates.map((rate) => [rate.fileKey, rate]));
		return files.flatMap((file) => byFile.get(file) ?? []);
	})
);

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
