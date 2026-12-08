import fs from 'node:fs/promises';
import path from 'node:path';
import type { MarketSeries } from '../src/lib/common/interfaces.ts';
import { closePool, getPool } from '../src/lib/common/db/pool.ts';
import {
	insertTicks,
	isPrivateLeague,
	refreshRealm,
	setNextChangeId,
	tickFromMarket,
	upsertMarket
} from '../src/lib/common/db/markets.ts';
import type { Realm } from '../src/lib/common/realm.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { runCommand } from './runCommand.ts';

const log = createLogger('import_markets');

const REALM: Realm = 'pc';

const MARKETS_PATH = 'static/markets';
const CACHE_PATH = 'static/cache';
const COMMIT_EVERY = 100;

const importMarkets = async (): Promise<void> => {
	const client = await getPool().reserve();
	let imported = 0;
	let skipped = 0;

	try {
		await client.unsafe('BEGIN');

		const leagues = await fs.readdir(MARKETS_PATH, { withFileTypes: true });
		for (const league of leagues) {
			if (!league.isDirectory()) continue;
			if (isPrivateLeague(league.name)) continue;

			const leaguePath = path.join(MARKETS_PATH, league.name);
			const files = await fs.readdir(leaguePath, { withFileTypes: true });
			for (const file of files) {
				if (!file.isFile()) continue;
				const filePath = path.join(leaguePath, file.name);

				const series = JSON.parse(await fs.readFile(filePath, { encoding: 'utf8' })) as MarketSeries;
				if (isPrivateLeague(series.league)) {
					skipped += 1;
					continue;
				}
				if (series.market_pair.length < 2) {
					skipped += 1;
					continue;
				}

				const [base, quote] = series.market_pair;
				const marketPk = await upsertMarket(client, REALM, series.league, series.market_id, base, quote);
				const ticks = series.data.map((entry) =>
					tickFromMarket(
						{
							league: series.league,
							market_id: series.market_id,
							market_pair: series.market_pair,
							highest_ratio: entry.highest_ratio,
							lowest_ratio: entry.lowest_ratio,
							volume_traded: entry.volume_traded,
							highest_stock: entry.highest_stock,
							lowest_stock: entry.lowest_stock
						},
						entry.timestamp
					)
				);
				await insertTicks(client, marketPk, ticks);

				imported += 1;
				if (imported % COMMIT_EVERY === 0) {
					await client.unsafe('COMMIT');
					await client.unsafe('BEGIN');
					log.info('import.progress', 'Imported markets', { realm: REALM, imported });
				}
			}
		}

		await client.unsafe('COMMIT');
	} catch (error) {
		await client.unsafe('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}

	const lastId = JSON.parse(await fs.readFile(path.join(MARKETS_PATH, 'lastId.json'), { encoding: 'utf8' })) as {
		lastId: number;
	};
	const snapshot = JSON.parse(
		await fs.readFile(path.join(CACHE_PATH, `${lastId.lastId}.json`), { encoding: 'utf8' })
	) as { next_change_id: number };
	await setNextChangeId(REALM, snapshot.next_change_id);
	await refreshRealm(REALM);

	log.info('import.completed', 'Market import completed', {
		realm: REALM, imported, skipped, nextChangeId: snapshot.next_change_id
	});
};

await runCommand(log, async () => {
	try {
		await importMarkets();
	} finally {
		await closePool();
	}
});
