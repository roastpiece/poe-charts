import { getMarketSeries } from '#lib/common/db/series.ts';
import { parseRealm } from '#lib/common/realm.ts';
import { MAX_SERIES_SPAN_SECONDS, MAX_SERIES_TICKS } from '#lib/common/seriesLimits.ts';

const DEFAULT_HOURS = 24;
const MAX_HOURS = 24 * 30;

const parseIntParam = (value: string | null, fallback: number): number => {
	if (!value) return fallback;
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) ? parsed : fallback;
};

const toMarketFileName = (marketPair: string): string => marketPair.replaceAll('/', '_').replaceAll('|', '-');

export const parseMarketQuery = (url: URL) => {
	const realm = parseRealm(url.searchParams.get('realm'));
	const league = url.searchParams.get('league') ?? 'Standard';
	const marketPair = url.searchParams.get('marketPair') ?? 'chaos|divine';
	const marketFile = url.searchParams.get('marketFile');
	return { realm, league, marketFileName: marketFile || toMarketFileName(marketPair) };
};

export const readSeries = async (url: URL) => {
	const { realm, league, marketFileName } = parseMarketQuery(url);

	const now = Math.floor(Date.now() / 1000);
	const end = parseIntParam(url.searchParams.get('end') ?? url.searchParams.get('to'), now);

	const hours = Math.max(1, Math.min(parseIntParam(url.searchParams.get('hours'), DEFAULT_HOURS), MAX_HOURS));
	const startByHours = end - hours * 3600;
	const start = parseIntParam(url.searchParams.get('start') ?? url.searchParams.get('from'), startByHours);

	if (start > end) {
		return Response.json({ error: 'Invalid timeframe: `start` must be less than or equal to `end`.' }, { status: 400 });
	}
	if (end - start > MAX_SERIES_SPAN_SECONDS) {
		return Response.json({ error: 'Range cannot be longer than 90 days.' }, { status: 400 });
	}

	const read = await getMarketSeries(realm, league, marketFileName, start, end);
	if (!read.ok) {
		if (read.reason === 'too_dense') {
			return Response.json({ error: `Range has more than ${MAX_SERIES_TICKS} ticks.` }, { status: 400 });
		}
		return Response.json(
			{
				error: 'Market data file not found for the provided league and market pair.'
			},
			{ status: 404 }
		);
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
		from: start,
		to: end,
		hours,
		data: market.data
	};
};
