import { getMarketSeries } from '#lib/common/db/series.ts';
import { MAX_SERIES_TICKS } from '#lib/common/seriesLimits.ts';
import { error } from '@sveltejs/kit';
import { rangeError, type MarketSeriesInput } from './marketInput';
import type { MarketSeries } from './types';

export async function readSeries({ realm, league, marketFile, start, end }: MarketSeriesInput): Promise<MarketSeries> {
	const invalid = rangeError(start, end);
	if (invalid) error(400, invalid);

	const read = await getMarketSeries(realm, league, marketFile, start, end);
	if (!read.ok) {
		if (read.reason === 'too_dense') error(400, `Range has more than ${MAX_SERIES_TICKS} ticks.`);
		error(404, 'Market data file not found for the provided league and market pair.');
	}

	const market = read.market;
	return {
		realm,
		league: market.league,
		marketId: market.marketId,
		marketFile: market.fileKey,
		marketPair: [market.baseItem, market.quoteItem],
		start,
		end,
		data: market.data
	};
}
