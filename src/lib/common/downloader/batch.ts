import type { ExchangeResponse } from '../interfaces.ts';
import type { Realm } from '../realm.ts';
import { refreshRealm } from '../db/refresh.ts';
import { getNextChangeId, saveExchangeBatch, type SyncTable } from '../db/markets.ts';
import { fetchExchange, sleep } from './fetchExchange.ts';
import { createLogger } from '../logger.ts';

const log = createLogger('downloader');

const HOUR_SECONDS = 3600;
const DAY_SECONDS = 24 * 3600;
const OLD_BATCH_SIZE = 20;

export type BatchDownload = {
	realm: Realm;
	startId: number;
	endId: number | null;
	/** `null` uses 20 for hours older than 24 hours and 1 after that. */
	batchSize: number | null;
	state: SyncTable;
};

function assertHourId(name: string, id: number): void {
	if (!Number.isSafeInteger(id) || id % HOUR_SECONDS !== 0) {
		throw new Error(`${name} must be an hour-aligned integer`);
	}
}

function automaticBatchSize(cursor: number): number {
	const cutoff = Math.floor(Date.now() / 1000) - DAY_SECONDS;
	if (cursor >= cutoff) return 1;
	const oldHours = Math.floor((cutoff - cursor) / HOUR_SECONDS);
	return Math.max(1, Math.min(OLD_BATCH_SIZE, oldHours));
}

async function fetchExchangePage(realm: Realm, id: number): Promise<ExchangeResponse | 'missing'> {
	const fetched = await fetchExchange(realm, id);
	if (!fetched.ok) {
		if (fetched.status === 404) return 'missing';
		throw new Error(`Currency exchange request failed: ${fetched.status} ${fetched.statusText}`);
	}
	if (fetched.wait > 0) {
		log.info('exchange.rate_limit_wait', 'Waiting before fetching again', { realm, cursor: id, waitSeconds: fetched.wait });
		await sleep(fetched.wait);
	}
	return fetched.data;
}

export async function downloadBatchedData(options: BatchDownload): Promise<void> {
	const explicit = options.batchSize;
	if (explicit != null && (!Number.isSafeInteger(explicit) || explicit < 1)) {
		throw new Error('batch_size must be a positive integer');
	}
	assertHourId('start_id', options.startId);
	if (options.endId != null) {
		assertHourId('end_id', options.endId);
		if (options.startId > options.endId) {
			throw new Error('start_id must be less than or equal to end_id');
		}
	}

	try {
		await downloadBatchedPages(options);
	} finally {
		await refreshRealm(options.realm);
	}
}

async function downloadBatchedPages(options: BatchDownload): Promise<void> {
	const { realm, state } = options;
	const explicit = options.batchSize;

	const untilLive = options.endId == null;
	const storedId = await getNextChangeId(realm, state);
	let cursor = options.startId;
	if (storedId != null && storedId > cursor && (options.endId == null || storedId <= options.endId)) {
		cursor = storedId;
		log.info('batch.resumed', 'Resuming exchange batch', { realm, cursor });
	} else {
		log.info('batch.started', 'Starting exchange batch', { realm, cursor });
	}

	while (options.endId == null || cursor <= options.endId) {
		const size = explicit ?? automaticBatchSize(cursor);
		const ids: number[] = [];
		for (let index = 0; index < size; index++) {
			const id = cursor + index * HOUR_SECONDS;
			if (options.endId != null && id > options.endId) break;
			ids.push(id);
		}
		if (ids.length === 0) break;

		const fetched = await Promise.all(ids.map((id) => fetchExchangePage(realm, id)));
		const pages: ExchangeResponse[] = [];
		for (let index = 0; index < fetched.length; index++) {
			const page = fetched[index];
			if (page === 'missing') {
				if (untilLive && index === 0) {
					log.info('batch.up_to_date', 'No newer exchange data', { realm, cursor });
					return;
				}
				throw new Error(`Currency exchange request failed: 404 for ${ids[index]}`);
			}
			pages.push(page);
		}

		let commitCount = pages.length;
		for (let index = 0; index < pages.length; index++) {
			const id = ids[index];
			const nextId = pages[index].next_change_id;
			if (nextId === id) {
				commitCount = index;
				break;
			}
			if (nextId !== id + HOUR_SECONDS) {
				throw new Error(
					`Unexpected next_change_id ${nextId} for ${id}; expected ${id + HOUR_SECONDS}`
				);
			}
		}

		if (commitCount > 0) {
			const nextChangeId = ids[commitCount - 1] + HOUR_SECONDS;
			await saveExchangeBatch(
				realm,
				pages.slice(0, commitCount).map((data, index) => ({
					data,
					timestamp: ids[index]
				})),
				nextChangeId,
				state
			);
			log.info('batch.committed', 'Committed exchange pages', {
				realm, pageCount: commitCount, nextChangeId
			});
		}

		if (commitCount < pages.length) {
			log.info('batch.up_to_date', 'No newer exchange data', { realm, cursor });
			return;
		}

		cursor = ids[ids.length - 1] + HOUR_SECONDS;
	}

	log.info('batch.completed', 'Exchange batch range complete', { realm, cursor });
}
