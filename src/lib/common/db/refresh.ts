import type { Realm } from '../realm.ts';
import { refreshMarketOptionBodies } from './marketOptionsBody.ts';
import { computeLeagueRankedPairs, leaderboardIsFresh, type TopPair } from './overview.ts';
import { getPool } from './pool.ts';
import { createLogger } from '../logger.ts';

const log = createLogger('database');

const refreshLeagueSummary = async (realm: Realm): Promise<void> => {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		const upserted = await client.query(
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
		const removed = await client.query(
			`DELETE FROM league_summary AS summary
			 WHERE summary.realm = $1
			   AND NOT EXISTS (
			     SELECT 1
			     FROM markets AS market
			     WHERE market.realm = summary.realm AND market.league = summary.league
			   )`,
			[realm]
		);
		await client.query('COMMIT');
		log.info('league_summary.refreshed', 'Refreshed league summary', {
			realm, leagueCount: upserted.rowCount ?? 0, removedCount: removed.rowCount ?? 0
		});
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
};

const writeLeaderboard = async (realm: Realm, league: string, endTs: number, ranked: TopPair[]): Promise<void> => {
	const client = await getPool().connect();
	try {
		await client.query('BEGIN');
		if (ranked.length === 0) {
			await client.query(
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
			await client.query('COMMIT');
			return;
		}

		await client.query(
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
		await client.query('COMMIT');
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
};

const refreshLeaderboard = async (realm: Realm): Promise<void> => {
	const leagues = await getPool().query<{ league: string; latest_ts: string | number | null }>(
		`SELECT league, latest_ts
		 FROM league_summary
		 WHERE realm = $1`,
		[realm]
	);

	for (const row of leagues.rows) {
		const endTs = row.latest_ts == null ? null : Number(row.latest_ts);
		if (endTs == null || !Number.isFinite(endTs)) continue;
		if (await leaderboardIsFresh(realm, row.league, endTs)) continue;

		const ranked = await computeLeagueRankedPairs(realm, row.league, endTs);
		await writeLeaderboard(realm, row.league, endTs, ranked);
		log.info('leaderboard.refreshed', 'Refreshed leaderboard', { realm, league: row.league, pairCount: ranked.length });
	}
};

/** Rebuild the realm's league summary, leaderboards whose latest tick moved, and stored chart options. */
export const refreshRealm = async (realm: Realm): Promise<void> => {
	await refreshLeagueSummary(realm);
	await refreshLeaderboard(realm);
	await refreshMarketOptionBodies(realm);
};
