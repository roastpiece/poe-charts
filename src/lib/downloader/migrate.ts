import fs from 'node:fs';
import fsAsync from 'node:fs/promises';

import type { ExchangeMarket, ExchangeResponse, MarketSeries } from '$lib/interfaces';
import { CACHE_PATH, getIds } from './downloader.ts';

const MARKETS_PATH = 'static/markets';

type LastId = {
    lastId: number;
}

const lastIdPath = `${MARKETS_PATH}/lastId.json`;
function getLastProcessedId(): number|null {
    try {
        const lastIdData: LastId = JSON.parse(fs.readFileSync(lastIdPath, {encoding: 'utf8'}));
        return lastIdData.lastId;
    } catch {
        return null;
    }
}

function saveLastProcessedId(lastId: number): void {
    fs.writeFileSync(lastIdPath, `{"lastId": ${lastId}}`);
}

export async function migrate() {
    let lastId = getLastProcessedId();
    const ids = getIds();
    
    if (ids.length == 0) {
        console.log("No data available. Canceling migration.")
        return;
    }
    if (lastId == null) lastId = ids[ids.length-1];

    if (ids.indexOf(lastId) === 0) {
        console.log("No NEW data available. Nothing to migrate.");
        return;
    }
    
    const dataToWrite = new Map<string, MarketSeries>();
    
    for (let idx = ids.indexOf(lastId)-1, currentId = ids[idx]; idx >= 0; --idx, currentId = ids[idx]) {
        console.log(`Migrating data from id: ${currentId} (${new Date(currentId*1000).toUTCString()})`)

        const data: ExchangeResponse = JSON.parse(fs.readFileSync(`${CACHE_PATH}/${currentId}.json`, {encoding: 'utf8'}));
        
        for (const market of data.markets) {
            // ignore private leagues
            if (market.league.includes("(PL")) continue;

            const leagueDirPath = `${MARKETS_PATH}/${market.league}`;
            try { fs.readdirSync(leagueDirPath) }
            catch {
                fs.mkdirSync(leagueDirPath);
            }
        }

        const migrations = data.markets.map(async (market) => {
            // ignore private leagues
            if (market.league.includes("(PL")) return;

            const escaped_market_id = market.market_id.replaceAll("/", "_").replaceAll("|", "-");
            const leagueDirPath = `${MARKETS_PATH}/${market.league}`;
            const marketFilePath = `${leagueDirPath}/${escaped_market_id}`;
            
            if (dataToWrite.has(marketFilePath)) {
                const series = dataToWrite.get(marketFilePath)!;
                series.data.push({
                    timestamp: currentId,
                    highest_ratio: market.highest_ratio,
                    lowest_ratio: market.lowest_ratio,
                    volume_traded: market.volume_traded,
                    highest_stock: market.highest_stock,
                    lowest_stock: market.lowest_stock,
                });
            } else {
                try {
                    const data: MarketSeries = JSON.parse(await fsAsync.readFile(marketFilePath, { encoding: 'utf8' }));
                    data.data.push({
                        timestamp: currentId,
                        highest_ratio: market.highest_ratio,
                        lowest_ratio: market.lowest_ratio,
                        volume_traded: market.volume_traded,
                        highest_stock: market.highest_stock,
                        lowest_stock: market.lowest_stock,
                    });
                    dataToWrite.set(marketFilePath, data);
                } catch {
                    const data: MarketSeries = {
                        league: market.league,
                        market_id: market.market_id,
                        market_pair: market.market_pair,
                        data: [{
                            timestamp: currentId,
                            highest_ratio: market.highest_ratio,
                            lowest_ratio: market.lowest_ratio,
                            volume_traded: market.volume_traded,
                            highest_stock: market.highest_stock,
                            lowest_stock: market.lowest_stock,
                        }]
                    };
                    dataToWrite.set(marketFilePath, data);
                }
            }
        });
        
        await Promise.all(migrations);
    }
    
    console.log("Writing files...");
    await Promise.all(dataToWrite.entries().map(async ([path, data]) => {
        await fsAsync.writeFile(path, JSON.stringify(data), { encoding: 'utf8' });
    }));
    
    saveLastProcessedId(ids[0]);
}

