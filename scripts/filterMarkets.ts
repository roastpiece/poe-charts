// CLI tool to filter markets based on given options
// 

import { filterMarkets, getItemDescriptions, type FilterOptions } from "../src/lib/util/filter.ts";


function printUsage() {
    console.log("Usage: ts-node scripts/filterMarkets.ts [--realm pc|poe2] [--league leagueName] [--orderBy volume|price|spread] [--reverseOrder]");
    console.log("Example: ts-node scripts/filterMarkets.ts --orderBy volume --reverseOrder");
}

const options: FilterOptions = {
    league: "Standard",
};

if (process.argv.length > 2) {
    for (let i = 2; i < process.argv.length; i++) {
        if (process.argv[i] === "--orderBy" && i + 1 < process.argv.length) {
            const orderBy = process.argv[i + 1] as "volume" | "price" | "spread";
            options.orderBy = orderBy;
            i++;
        } else if (process.argv[i] === "--reverseOrder") {
            options.reverseOrder = true;
        } else if (process.argv[i] === "--league" && i + 1 < process.argv.length) {
            options.league = process.argv[i + 1];
            i++;
        } else if (process.argv[i] === "--realm" && i + 1 < process.argv.length) {
            const realm = process.argv[i + 1];
            if (realm !== "pc" && realm !== "poe2") {
                printUsage();
                process.exit(1);
            }
            options.realm = realm;
            i++;
        } else {
            printUsage();
            process.exit(1);
        }
    }
}

const markets = await filterMarkets(options);
if (options.reverseOrder) {
    markets.reverse();
}

const itemDescriptions = await getItemDescriptions(options.realm ?? "pc");

console.log(`Filtered Markets for league: ${options.league}`);
console.log(`Order By: ${options.orderBy ?? "none"}`);
console.log(`Reverse Order: ${options.reverseOrder ? "yes" : "no"}`);/* 
console.log("Results:"); */
markets.forEach((market, index) => {
    const marketNames = Object.keys(market.highest_ratio);
    const aItemName = itemDescriptions[marketNames[0]]?.name || marketNames[0];
    const bItemName = itemDescriptions[marketNames[1]]?.name || marketNames[1];
    const lowRatio = Object.values(market.lowest_ratio)[0] as number / (Object.values(market.lowest_ratio)[1] as number);
    const highRatio =  Object.values(market.highest_ratio)[0] as number / (Object.values(market.highest_ratio)[1] as number);

    console.log(`${index + 1}. Market: ${aItemName} / ${bItemName}`);
    console.log(`   Volume: ${market.volume_traded[marketNames[0]]}`);
    console.log(`   Spread: ${highRatio - lowRatio}`);
    console.log(`   Lo Ratio: ${lowRatio}`);
    console.log(`   Hi Ratio: ${highRatio}`);
});
