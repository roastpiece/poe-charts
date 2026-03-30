import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { getServiceAccessToken } from '$lib/server/poe-oauth';

type ExchangeMarket = {
	league: string;
	market_id: string;
	lowest_ratio?: Record<string, number>;
	highest_ratio?: Record<string, number>;
};

type ExchangeResponse = {
	next_change_id: number;
	markets: ExchangeMarket[];
};

const API_BASE = 'https://api.pathofexile.com';
const DEFAULT_HOURS = 24;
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
	const realm = url.searchParams.get('realm') ?? 'pc';
	const league = url.searchParams.get('league') ?? 'Standard';
	const marketId = url.searchParams.get('marketId') ?? 'chaos|divine';
	const hours = Math.max(1, Math.min(toNumber(url.searchParams.get('hours'), DEFAULT_HOURS), MAX_HOURS));
	let token: string | undefined = env.POE_ACCESS_TOKEN;

	if (!token) {
		try {
			token = await getServiceAccessToken(fetch);
		} catch (oauthError) {
			return json(
				{
					error: 'Failed to acquire OAuth access token',
					details: oauthError instanceof Error ? oauthError.message : 'Unknown OAuth error'
				},
				{ status: 502 }
			);
		}
	}

	if (!token) {
		return json(
			{
				error:
					'Missing authentication. Set POE_ACCESS_TOKEN, or configure POE_CLIENT_ID + POE_CLIENT_SECRET for OAuth client_credentials.'
			},
			{ status: 400 }
		);
	}

	const headers = {
		Authorization: `Bearer ${token}`
	};

	const nowHour = toHourTimestamp(Date.now());
	const points: Array<{ time: number; value: number }> = [];
	const targetMarket = marketId.toLowerCase();
	const baseCurrency = targetMarket.split('|')[0];

	for (let i = hours; i >= 1; i -= 1) {
		const hourId = nowHour - i * 3600;
		const response = await fetch(`${API_BASE}/currency-exchange/${realm}/${hourId}`, {
			headers
		});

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
