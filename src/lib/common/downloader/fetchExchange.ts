import type { ExchangeResponse } from '../interfaces.ts';
import { rateLimitWaitSeconds } from './rateLimit.ts';

export const API_BASE = 'https://web.poecdn.com/api';

export const sleep = (seconds: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** `null` requests the latest page (`/currency-exchange/`). A number is appended, including 0. */
export const exchangeUrl = (id: number | null): string => {
	if (id == null) return `${API_BASE}/currency-exchange/`;
	return `${API_BASE}/currency-exchange/${id}`;
};

export type ExchangeFetch =
	| { ok: true; data: ExchangeResponse; wait: number }
	| { ok: false; status: number; statusText: string };

export const fetchExchange = async (id: number | null): Promise<ExchangeFetch> => {
	const url = exchangeUrl(id);
	const loggedId = id ?? 0;

	while (true) {
		console.log(`Fetching id: ${loggedId} (${new Date(loggedId * 1000).toISOString()})`);
		const result = await fetch(url);
		const wait = rateLimitWaitSeconds(result.headers, result.status);

		if (!result.ok) {
			if (result.status === 429) {
				await result.body?.cancel();
				console.log(`Rate Limited: waiting ${wait} seconds`);
				await sleep(wait);
				continue;
			}
			return { ok: false, status: result.status, statusText: result.statusText };
		}

		const data = (await result.json()) as ExchangeResponse;
		return { ok: true, data, wait };
	}
};
