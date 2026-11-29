import type { ExchangeResponse } from '$lib/interfaces';
import fs from 'node:fs';
import { getNextChangeId, saveExchangePage } from '../db/markets.ts';
import { rateLimitWaitSeconds } from './rateLimit.ts';

const API_BASE = 'https://web.poecdn.com/api';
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

function sleep(seconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

export async function downloadLatestData() {
    const storedId = await getNextChangeId();
    const lastId = storedId ?? getNextIdFromCache();
    console.log(`Last Id: ${lastId}`);

    let nextId = 0;
    if (lastId != null) nextId = lastId;

    while (true) {
        let url = `${API_BASE}/currency-exchange/`;
        if (nextId != 0) url += `${nextId}`;

        console.log(`Fetching id: ${nextId} (${new Date(nextId * 1000).toISOString()})`);
        const result = await fetch(url);
        const wait = rateLimitWaitSeconds(result.headers, result.status);

        if (!result.ok) {
            if (result.status === 429) {
                await result.body?.cancel();
                console.log(`Rate Limited: waiting ${wait} seconds`);
                await sleep(wait);
                continue;
            }
            if (result.status === 404) {
                console.log('No newer data exists. Done.');
                break;
            }
            throw new Error(`Currency exchange request failed: ${result.status} ${result.statusText}`);
        }

        const data: ExchangeResponse = await result.json();
        if (data.next_change_id === nextId) {
            console.log('No newer data exists. Done.');
            break;
        }

        await saveExchangePage(data, nextId);
        nextId = data.next_change_id;
        if (wait > 0) {
            console.log(`Rate limit: waiting ${wait} seconds`);
            await sleep(wait);
        }
    }
}
