import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getMarketSeries } from '$lib/db/markets';

const DEFAULT_HOURS = 24;
const MAX_HOURS = 24 * 30;

const toNumber = (value: string | null, fallback: number): number => {
	if (!value) return fallback;
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) ? parsed : fallback;
};

const toUnixSeconds = (value: string | null, fallback: number): number => {
	if (!value) return fallback;
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) ? parsed : fallback;
};

const toMarketFileName = (marketPair: string): string => marketPair.replaceAll('/', '_').replaceAll('|', '-');

export const GET: RequestHandler = async ({ url }) => {
	const league = url.searchParams.get('league') ?? 'Standard';
	const marketPair = url.searchParams.get('marketPair') ?? 'chaos|divine';
	const marketFile = url.searchParams.get('marketFile');

	const now = Math.floor(Date.now() / 1000);
	const end = toUnixSeconds(url.searchParams.get('end') ?? url.searchParams.get('to'), now);

	const hours = Math.max(1, Math.min(toNumber(url.searchParams.get('hours'), DEFAULT_HOURS), MAX_HOURS));
	const startByHours = end - hours * 3600;
	const start = toUnixSeconds(url.searchParams.get('start') ?? url.searchParams.get('from'), startByHours);

	if (start > end) {
		return json({ error: 'Invalid timeframe: `start` must be less than or equal to `end`.' }, { status: 400 });
	}

	const marketFileName = marketFile && marketFile.length > 0 ? marketFile : toMarketFileName(marketPair);
	const market = await getMarketSeries(league, marketFileName, start, end);
	if (!market) {
		return json(
			{
				error: 'Market data file not found for the provided league and market pair.'
			},
			{ status: 404 }
		);
	}

	return json({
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
	});
};
