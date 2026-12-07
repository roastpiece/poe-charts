import type { ExchangeResponse } from '../interfaces.ts';
import type { Realm } from '../realm.ts';
import { rateLimitWaitSeconds } from './rateLimit.ts';
import { createLogger } from '../logger.ts';

const log = createLogger('downloader');

export const API_BASE = 'https://web.poecdn.com/api';

export const sleep = (seconds: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** `null` requests the first hour of history. A number is that hour's unix timestamp. */
export const exchangeUrl = (realm: Realm, id: number | null): string => {
	if (realm === 'pc') {
		if (id == null) return `${API_BASE}/currency-exchange/`;
		return `${API_BASE}/currency-exchange/${id}`;
	}
	if (id == null) return `${API_BASE}/currency-exchange/${realm}/`;
	return `${API_BASE}/currency-exchange/${realm}/${id}`;
};

export type ExchangeFetch =
	| { ok: true; data: ExchangeResponse; wait: number }
	| { ok: false; status: number; statusText: string };

export const fetchExchange = async (realm: Realm, id: number | null): Promise<ExchangeFetch> => {
	const url = exchangeUrl(realm, id);
	while (true) {
		log.info('exchange.fetch', 'Fetching exchange page', { realm, cursor: id });
		const result = await fetch(url);
		const wait = rateLimitWaitSeconds(result.headers, result.status);

		if (!result.ok) {
			if (result.status === 429) {
				await result.body?.cancel();
				log.warn('exchange.rate_limited', 'Exchange feed rate limit reached', { realm, cursor: id, status: 429, waitSeconds: wait });
				await sleep(wait);
				continue;
			}
			return { ok: false, status: result.status, statusText: result.statusText };
		}

		const data = (await result.json()) as ExchangeResponse;
		return { ok: true, data, wait };
	}
};
