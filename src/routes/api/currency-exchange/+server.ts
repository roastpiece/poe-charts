import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { getServiceAccessToken } from '$lib/server/poe-oauth';
import type { ExchangeMarket, ExchangeResponse } from '$lib/interfaces';

const API_BASE = 'https://web.poecdn.com/api';
const DEFAULT_HOURS = 1;
const MAX_HOURS = 168;

const toHourTimestamp = (timestampMs: number): number =>
	Math.floor(timestampMs / 1000 / 3600) * 3600;

const toNumber = (value: string | null, fallback: number): number => {
	if (!value) return fallback;
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) ? parsed : fallback;
};

const getMidRatio = (market: ExchangeMarket, baseCurrency: string): number | null => {
	const low = market.lowest_ratio?.[baseCurrency];
	const high = market.highest_ratio?.[baseCurrency];
	if (typeof low !== 'number' && typeof high !== 'number') return null;
	if (typeof low === 'number' && typeof high === 'number') {
		return (low + high) / 2;
	}

	return low ?? high ?? null;
};

export const GET: RequestHandler = async ({ fetch, url }) => {
	let realm: string|null = null
	if (url.searchParams.has('realm') && url.searchParams.get('realm') !== '')
 		realm = url.searchParams.get('realm');

	const league = url.searchParams.get('league') ?? 'Standard';
	const marketId = url.searchParams.get('marketId') ?? 'chaos|divine';

	let hours: number|null = null;
	if (url.searchParams.has('hours'))
		hours = Math.max(1, Math.min(toNumber(url.searchParams.get('hours'), DEFAULT_HOURS), MAX_HOURS));
	else hours = DEFAULT_HOURS;

	const nowHour = toHourTimestamp(Date.now());
	const points: Array<{ time: number; value: number }> = [];
	const targetMarket = marketId.toLowerCase();
	const baseCurrency = targetMarket.split('|')[0];

	for (let i = hours; i >= 1; i -= 1) {
		const hourId = nowHour - i * 3600;
		let url = `${API_BASE}/currency-exchange/`;
		if (realm != null) url += `${realm}/`;
		url += `${hourId}`;
		console.log(url);
		const response = await fetch(url);

		if (!response.ok) {
			const body = await response.text();
			return json(
				{
					error: `Path of Exile API error (${response.status})`,
					details: body || response.statusText
				},
				{ status: response.status }
			);
		}

		const payload = (await response.json()) as ExchangeResponse;
		const market = payload.markets.find(
			(entry) => entry.market_id.toLowerCase() === targetMarket && entry.league === league
		);

		if (!market) continue;

		const ratio = getMidRatio(market, baseCurrency);
		if (ratio == null) continue;

		points.push({ time: hourId, value: ratio });
	}

	return json({
		realm,
		league,
		marketId,
		hours,
		points
	});
};
