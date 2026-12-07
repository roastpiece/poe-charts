import type { ExchangeResponse } from '../interfaces.ts';
import fs from 'node:fs';
import type { Realm } from '../realm.ts';
import { getNextChangeId, saveExchangePage } from '../db/markets.ts';
import { downloadBatchedData } from './batch.ts';
import { fetchExchange, sleep } from './fetchExchange.ts';
import { createLogger } from '../logger.ts';

const log = createLogger('downloader');

export const CACHE_PATH = 'static/cache';
const HOUR_SECONDS = 3600;

function getNextIdFromCache(): number | null {
	try {
		const files = fs.readdirSync(CACHE_PATH, {
			withFileTypes: false,
			recursive: false
		});

		const ids = files
			.filter((name) => name.indexOf('.json') !== -1)
			.map((name) => name.slice(0, name.indexOf('.json')))
			.map((name) => Number.parseInt(name.toString()))
			.toSorted((a, b) => b - a);

		const lastId = ids[0];
		if (lastId == null) return null;

		const lastData: ExchangeResponse = JSON.parse(
			fs.readFileSync(`${CACHE_PATH}/${lastId}.json`, {
				encoding: 'utf8'
			})
		);

		return lastData.next_change_id;
	} catch {
		return null;
	}
}

/** The no-id response is the first hour. Its timestamp is one hour before `next_change_id`. */
async function bootstrapRealm(realm: Realm): Promise<number> {
	const fetched = await fetchExchange(realm, null);
	if (!fetched.ok) {
		throw new Error(`Currency exchange request failed: ${fetched.status} ${fetched.statusText}`);
	}

	const timestamp = fetched.data.next_change_id - HOUR_SECONDS;
	if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
		throw new Error(`Unexpected next_change_id ${fetched.data.next_change_id}`);
	}

	await saveExchangePage(realm, fetched.data, timestamp);
	if (fetched.wait > 0) {
		log.info('exchange.rate_limit_wait', 'Waiting before fetching again', { realm, waitSeconds: fetched.wait });
		await sleep(fetched.wait);
	}
	return fetched.data.next_change_id;
}

export async function downloadLatestData(realm: Realm) {
	const storedId = await getNextChangeId(realm);
	const lastId = storedId ?? (realm === 'pc' ? getNextIdFromCache() : null);
	log.info('exchange.cursor', 'Loaded exchange cursor', { realm, cursor: lastId });

	const startId = lastId ?? (await bootstrapRealm(realm));
	await downloadBatchedData({
		realm,
		startId,
		endId: null,
		batchSize: null,
		state: 'sync_state'
	});
}
