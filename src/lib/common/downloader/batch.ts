import type { ExchangeResponse } from '../interfaces.ts';
import { getBatchNextChangeId, saveExchangeBatch } from '../db/markets.ts';
import { fetchExchange, sleep } from './fetchExchange.ts';

const HOUR_SECONDS = 3600;

function assertHourId(name: string, id: number): void {
    if (!Number.isSafeInteger(id) || id % HOUR_SECONDS !== 0) {
        throw new Error(`${name} must be an hour-aligned integer`);
    }
}

async function fetchExchangePage(id: number): Promise<ExchangeResponse> {
    const fetched = await fetchExchange(id);
    if (!fetched.ok) {
        throw new Error(`Currency exchange request failed: ${fetched.status} ${fetched.statusText}`);
    }
    if (fetched.wait > 0) {
        console.log(`Rate limit: waiting ${fetched.wait} seconds`);
        await sleep(fetched.wait);
    }
    return fetched.data;
}

export async function downloadBatchedData(batchSize: number, startId: number, endId: number): Promise<void> {
    if (!Number.isSafeInteger(batchSize) || batchSize < 1) {
        throw new Error('batch_size must be a positive integer');
    }
    assertHourId('start_id', startId);
    assertHourId('end_id', endId);
    if (startId > endId) {
        throw new Error('start_id must be less than or equal to end_id');
    }

    const storedId = await getBatchNextChangeId();
    let cursor = startId;
    if (storedId != null && storedId > startId && storedId <= endId) {
        cursor = storedId;
        console.log(`Resuming batch at ${cursor} (${new Date(cursor * 1000).toISOString()})`);
    } else {
        console.log(`Starting batch at ${cursor} (${new Date(cursor * 1000).toISOString()})`);
    }

    while (cursor <= endId) {
        const ids: number[] = [];
        for (let index = 0; index < batchSize; index++) {
            const id = cursor + index * HOUR_SECONDS;
            if (id > endId) break;
            ids.push(id);
        }

        const pages = await Promise.all(ids.map((id) => fetchExchangePage(id)));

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
                pages.slice(0, commitCount).map((data, index) => ({
                    data,
                    timestamp: ids[index]
                })),
                nextChangeId
            );
            console.log(
                `Committed ${commitCount} pages through ${new Date((nextChangeId - HOUR_SECONDS) * 1000).toISOString()}`
            );
        }

        if (commitCount < pages.length) {
            console.log('No newer data exists. Done.');
            return;
        }

        cursor = ids[ids.length - 1] + HOUR_SECONDS;
    }

    console.log('Batch range complete.');
}
