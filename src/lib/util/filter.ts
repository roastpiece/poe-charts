import type { MarketSeries, MarketSeriesEntry } from "$lib/interfaces";
import fsAsync from 'node:fs/promises';

export type FilterOptions = {
    league: string;
    orderBy?: "volume" | "price" | "spread";
    reverseOrder?: boolean;
    baseCurrency?: string;
}

const MARKETS_PATH = 'static/markets';

export type ItemDescriptions = {
    [key: string]: ItemDescription;
}
export type ItemDescription = {
    name: string;
}

export async function getItemDescriptions(): Promise<ItemDescriptions> {
    return JSON.parse(await fsAsync.readFile("static/base_items.json", { encoding: 'utf8' })) as ItemDescriptions;
}

export async function filterMarkets(options: FilterOptions): Promise<MarketSeriesEntry[]> {
    const marketFiles = await fsAsync.readdir(`${MARKETS_PATH}/${options.league}`, { withFileTypes: false });
    
    const entries = await Promise.all(marketFiles.map(async (file) => {
        const filePath = `${MARKETS_PATH}/${options.league}/${file}`;
        const market: MarketSeries = JSON.parse(await fsAsync.readFile(filePath, 'utf-8'));
        const lastEntry = market.data[market.data.length - 1];
        return lastEntry;
    }));
    
    if (options.orderBy) {
        switch (options.orderBy) {
            case "volume":
                return entries.toSorted((a, b) => Object.values(a.volume_traded)[0] - Object.values(b.volume_traded)[0]);
                
            case "price":
                return entries.toSorted((a, b) => {
                    const aBaseMean = (Object.values(a.highest_ratio)[0] + Object.values(a.lowest_ratio)[0]) / 2;
                    const aQuoteMean = (Object.values(a.highest_ratio)[1] + Object.values(a.lowest_ratio)[1]) / 2;
                    
                    const bBaseMean = (Object.values(b.highest_ratio)[0] + Object.values(b.lowest_ratio)[0]) / 2;
                    const bQuoteMean = (Object.values(b.highest_ratio)[1] + Object.values(b.lowest_ratio)[1]) / 2;
                    
                    const aPrice = aBaseMean / aQuoteMean;
                    const bPrice = bBaseMean / bQuoteMean;
                    
                    return aPrice - bPrice;
                });
                
            // differen between lowest and highest ratio, the larger the spread the better
            case "spread":
                return entries.toSorted((a, b) => {
                    const aHighRatio = Object.values(a.highest_ratio)[0] / Object.values(a.highest_ratio)[1];
                    const aLowRatio = Object.values(a.lowest_ratio)[0] / Object.values(a.lowest_ratio)[1];
                    const aSpread = (aHighRatio - aLowRatio) / aLowRatio;
                    
                    const bHighRatio = Object.values(b.highest_ratio)[0] / Object.values(b.highest_ratio)[1];
                    const bLowRatio = Object.values(b.lowest_ratio)[0] / Object.values(b.lowest_ratio)[1];
                    const bSpread = (bHighRatio - bLowRatio) / aHighRatio;
                    
                    if (isNaN(aSpread) || isNaN(bSpread))
                        return -1;

                    return aSpread - bSpread;
                });
        }
    }
    
    return entries;
}
