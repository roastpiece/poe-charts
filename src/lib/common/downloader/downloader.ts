import type { ExchangeResponse } from '../interfaces.ts';
import fs from 'node:fs';
import { getNextChangeId, saveExchangePage } from '../db/markets.ts';
import { fetchExchange, sleep } from './fetchExchange.ts';

export const CACHE_PATH = 'static/cache';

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

export async function downloadLatestData() {
    const storedId = await getNextChangeId();
    const lastId = storedId ?? getNextIdFromCache();
    console.log(`Last Id: ${lastId}`);

    let nextId = 0;
    if (lastId != null) nextId = lastId;

    while (true) {
        const fetched = await fetchExchange(nextId === 0 ? null : nextId);

        if (!fetched.ok) {
            if (fetched.status === 404) {
                console.log('No newer data exists. Done.');
                break;
            }
            throw new Error(`Currency exchange request failed: ${fetched.status} ${fetched.statusText}`);
        }

        if (fetched.data.next_change_id === nextId) {
            console.log('No newer data exists. Done.');
            break;
        }

        await saveExchangePage(fetched.data, nextId);
        nextId = fetched.data.next_change_id;
        if (fetched.wait > 0) {
            console.log(`Rate limit: waiting ${fetched.wait} seconds`);
            await sleep(fetched.wait);
        }
    }
}
