import { json } from '@sveltejs/kit';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import type { MarketSeries } from '$lib/interfaces';

const MARKETS_PATH = path.resolve('static/markets');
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

const isPathInDirectory = (targetPath: string, directory: string): boolean => {
	const relative = path.relative(directory, targetPath);
	return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
};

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
	const marketPath = path.resolve(MARKETS_PATH, league, marketFileName);

	if (!isPathInDirectory(marketPath, MARKETS_PATH)) {
		return json({ error: 'Invalid league or market pair.' }, { status: 400 });
	}

	let market: MarketSeries;
	try {
		const fileContent = await fs.readFile(marketPath, { encoding: 'utf8' });
		market = JSON.parse(fileContent) as MarketSeries;
	} catch {
		return json(
			{
				error: 'Market data file not found for the provided league and market pair.'
			},
			{ status: 404 }
		);
	}

	const data = market.data
		.filter((entry) => entry.timestamp >= start && entry.timestamp <= end)
		.sort((a, b) => a.timestamp - b.timestamp);

	return json({
		league: market.league,
		marketId: market.market_id,
		marketFile: marketFileName,
		marketPair: market.market_pair,
		start,
		end,
		from: start,
		to: end,
		hours,
		data
	});
};
