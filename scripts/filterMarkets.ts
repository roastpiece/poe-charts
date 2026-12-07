import { closePool } from '../src/lib/common/db/pool.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { isRealm } from '../src/lib/common/realm.ts';
import { filterMarkets, getItemDescriptions, type FilterOptions } from '../src/lib/util/filter.ts';
import { CommandUsageError, runCommand } from './runCommand.ts';

const log = createLogger('filter_markets');
const usage = 'Usage: node scripts/filterMarkets.ts [--realm pc|poe2] [--league leagueName] [--orderBy volume|price|spread] [--reverseOrder]';

await runCommand(log, async () => {
	const options: FilterOptions = { league: 'Standard' };
	for (let i = 2; i < process.argv.length; i++) {
		const flag = process.argv[i];
		const value = process.argv[i + 1];
		if (flag === '--reverseOrder') {
			options.reverseOrder = true;
			continue;
		}
		if (flag === '--orderBy' && value != null) {
			options.orderBy = value as FilterOptions['orderBy'];
		} else if (flag === '--league' && value != null) {
			options.league = value;
		} else if (flag === '--realm' && value != null && isRealm(value)) {
			options.realm = value;
		} else {
			throw new CommandUsageError(usage);
		}
		i++;
	}

	try {
		const markets = await filterMarkets(options);
		if (options.reverseOrder) markets.reverse();

		const realm = options.realm ?? 'pc';
		const descriptions = await getItemDescriptions(realm);
		const { league, orderBy = null, reverseOrder = false } = options;
		log.info('markets.filtered', 'Filtered markets', { realm, league, orderBy, reverseOrder, count: markets.length });

		markets.forEach((market, index) => {
			const [baseKey, quoteKey] = Object.keys(market.highest_ratio);
			const [lowBase, lowQuote] = Object.values(market.lowest_ratio);
			const [highBase, highQuote] = Object.values(market.highest_ratio);
			const lowRatio = lowBase / lowQuote;
			const highRatio = highBase / highQuote;
			log.info('markets.result', 'Market result', {
				realm,
				league,
				rank: index + 1,
				base: descriptions[baseKey]?.name || baseKey,
				quote: descriptions[quoteKey]?.name || quoteKey,
				volume: market.volume_traded[baseKey],
				spread: highRatio - lowRatio,
				lowRatio,
				highRatio
			});
		});
	} finally {
		await closePool();
	}
});
