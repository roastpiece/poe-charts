import { SQL } from 'bun';
import type { Realm } from '../realm.ts';
import { refreshMarketOptionBodies } from './marketOptionsBody.ts';
import { computeLeagueRankedPairs, type TopPair } from './overview.ts';
import { rebuildOverviewGroups } from './overviewSnapshot.ts';
import { getPool, query } from './pool.ts';
import { createLogger } from '../logger.ts';

const log = createLogger('database');

const refreshLeagueSummary = async (realm: Realm): Promise<void> => {
	const counts = await getPool().begin(async (client) => {
		const upserted = await client.unsafe(
			`INSERT INTO league_summary (realm, league, latest_ts, last_traded_ts)
			 SELECT realm, league, MAX(latest_ts), MAX(last_traded_ts)
			 FROM markets
			 WHERE realm = $1
			 GROUP BY realm, league
			 ON CONFLICT (realm, league) DO UPDATE
			 SET latest_ts = EXCLUDED.latest_ts,
			     last_traded_ts = EXCLUDED.last_traded_ts`,
			[realm]
		);
		const removed = await client.unsafe(
			`DELETE FROM league_summary AS summary
			 WHERE summary.realm = $1
			   AND NOT EXISTS (
			     SELECT 1
			     FROM markets AS market
			     WHERE market.realm = summary.realm AND market.league = summary.league
			   )`,
			[realm]
		);
		return { leagueCount: upserted.count, removedCount: removed.count };
	});
	log.info('league_summary.refreshed', 'Refreshed league summary', { realm, ...counts });
};

const writeRankedMarkets = async (
	client: SQL,
	realm: Realm,
	league: string,
	endTs: number,
	ranked: TopPair[]
): Promise<void> => {
	if (ranked.length === 0) {
		await client.unsafe(
			`UPDATE markets
			 SET volume_base_24h = 0,
			     volume_quote_24h = 0,
			     divine_volume_24h = NULL,
			     displayed_base_item = NULL,
			     displayed_quote_item = NULL,
			     leaderboard_end_ts = $3::int
			 WHERE realm = $1 AND league = $2`,
			[realm, league, endTs]
		);
		return;
	}

	await client.unsafe(
		`UPDATE markets AS m
		 SET volume_base_24h = COALESCE(r.volume_base_24h, 0),
		     volume_quote_24h = COALESCE(r.volume_quote_24h, 0),
		     divine_volume_24h = r.divine_volume_24h,
		     displayed_base_item = r.displayed_base_item,
		     displayed_quote_item = r.displayed_quote_item,
		     leaderboard_end_ts = $3::int
		 FROM markets AS src
		 LEFT JOIN unnest(
		   $4::text[],
		   $5::bigint[],
		   $6::bigint[],
		   $7::double precision[],
		   $8::text[],
		   $9::text[]
		 ) AS r(
		   file_key,
		   volume_base_24h,
		   volume_quote_24h,
		   divine_volume_24h,
		   displayed_base_item,
		   displayed_quote_item
		 ) ON r.file_key = src.file_key
		 WHERE m.id = src.id
		   AND src.realm = $1
		   AND src.league = $2`,
		[
			realm,
			league,
			endTs,
			ranked.map((pair) => pair.fileKey),
			ranked.map((pair) => pair.baseVolume),
			ranked.map((pair) => pair.quoteVolume),
			ranked.map((pair) =>
				pair.divineVolume != null && Number.isFinite(pair.divineVolume) ? pair.divineVolume : null
			),
			ranked.map((pair) => pair.baseItem),
			ranked.map((pair) => pair.quoteItem)
		]
	);
};

const publishLeagueOverview = (realm: Realm, league: string) =>
	getPool().begin('ISOLATION LEVEL REPEATABLE READ', async (client) => {
		const [summary] = await query<{ latest_ts: number | null; overview_end_ts: number | null }>(
			`SELECT latest_ts, overview_end_ts
			 FROM league_summary
			 WHERE realm = $1 AND league = $2
			 FOR UPDATE`,
			[realm, league],
			client
		);
		const endTs = summary?.latest_ts;
		if (endTs == null) return null;

		const [pending] = await query<{ pending: boolean }>(
			`SELECT EXISTS (
			   SELECT 1 FROM markets
			   WHERE realm = $1 AND league = $2 AND leaderboard_end_ts IS DISTINCT FROM $3::int
			 ) AS pending`,
			[realm, league, endTs],
			client
		);
		if (!pending.pending && summary.overview_end_ts === endTs) return null;

		// An existing installation can build its first groups from already ranked markets.
		let pairCount: number | undefined;
		if (pending.pending) {
			const ranked = await computeLeagueRankedPairs(realm, league, endTs, client);
			await writeRankedMarkets(client, realm, league, endTs, ranked);
			pairCount = ranked.length;
		}
		await rebuildOverviewGroups(client, realm, league, endTs);
		return { endTs, pairCount };
	});

export const refreshOverviewLeaderboards = async (realm: Realm): Promise<void> => {
	const leagues = await query<{ league: string }>(
		`SELECT league FROM league_summary WHERE realm = $1 AND latest_ts IS NOT NULL ORDER BY league`,
		[realm]
	);

	for (const { league } of leagues) {
		for (let attempt = 1; ; attempt++) {
			try {
				const published = await publishLeagueOverview(realm, league);
				if (published) {
					log.info('leaderboard.refreshed', 'Refreshed leaderboard', { realm, league, ...published });
				}
				break;
			} catch (error) {
				// Refresh or ingestion changed a row after this transaction took its snapshot.
				if (!(error instanceof SQL.PostgresError) || error.errno !== '40001' || attempt === 3) throw error;
			}
		}
	}
};

/** Rebuild the realm's league summary, leaderboards whose latest tick moved, and stored chart options. */
export const refreshRealm = async (realm: Realm): Promise<void> => {
	await refreshLeagueSummary(realm);
	await refreshOverviewLeaderboards(realm);
	await refreshMarketOptionBodies(realm);
};
