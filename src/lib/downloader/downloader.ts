import type { ExchangeResponse } from '$lib/interfaces';
import fs from 'node:fs';

const API_BASE = 'https://web.poecdn.com/api';
export const CACHE_PATH = 'static/cache';

export function getIds(): number[] {
    const files = fs.readdirSync(CACHE_PATH, {
        withFileTypes: false,
        recursive: false
    });
    
    const ids = files
        .filter((name) => name.indexOf(".json") !== -1)
        .map((name) => name.slice(0, name.indexOf(".json")))
        .map((name) => Number.parseInt(name.toString())).toSorted((a,b) => b-a);
        
    return ids;
}

function getNextId(): number|null
{
    const ids = getIds();
    const lastId = ids[0];
    if (lastId == null)
        return null;
    
    const lastData: ExchangeResponse = JSON.parse(
        fs.readFileSync(`${CACHE_PATH}/${lastId}.json`, {
            encoding: 'utf8',
        })
    );
    
    return lastData.next_change_id;
}

export async function downloadLatestData() {
    const lastId = getNextId();
    console.log(`Last Id: ${lastId}`);
    
    let nextId = 0;
    if (lastId != null)
        nextId = lastId;

    while (true) {
	    let url = `${API_BASE}/currency-exchange/`;
        if (nextId != 0)
            url += `${nextId}`;
        
        console.log(`Fetching id: ${nextId} (${new Date(nextId*1000).toISOString()})`);
        const result = await fetch(url);
        
        if (!result.ok) {
            // rate limited
            if (result.status === 429) {
                const delay = result.headers.get("Retry-After");
                if (delay != null) {
                    console.log(`Rate Limited: waiting ${delay} seconds`);
                    await new Promise((resolve) => setTimeout(() => {}, Number.parseInt(delay) * 1000));
                    continue;
                }
            }
        }
        
        const data: ExchangeResponse = await result.json();
        if (data.next_change_id === nextId) {
            console.log("No newer data exists. Done.")
            break;
        }
        
        fs.writeFileSync(`${CACHE_PATH}/${nextId}.json`, JSON.stringify(data), {
            encoding: 'utf8',
        });
        nextId = data.next_change_id;
    }
}