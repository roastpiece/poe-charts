import { STALE_LEAGUE_SECONDS, sortLeagueSummaries, type LeagueSummary } from '../leagueSummaries.ts';
import type { Realm } from '../realm.ts';
import { getPool } from './pool.ts';

export { isHardcoreLeague, isPrivateLeague, isStandardLeague } from '../leagueNames.ts';
export {
	STALE_LEAGUE_SECONDS,
	activeLeagueSummaries,
	pickDefaultLeague,
	sortLeagueSummaries,
	type LeagueSummary
} from '../leagueSummaries.ts';

type LeagueRow = {
	league: string;
	latest_ts: string | number | null;
	last_traded_ts?: string | number | null;
	traded?: boolean | null;
};

const timestamp = (value: string | number | null | undefined): number | null => {
	if (value == null) return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
};

const summariesFromAggregate = (rows: LeagueRow[]): LeagueSummary[] =>
	sortLeagueSummaries(
		rows.map((row) => ({
			league: row.league,
			latestTs: timestamp(row.latest_ts),
			traded: row.traded === true
		}))
	);

const summariesFromTable = (rows: LeagueRow[]): LeagueSummary[] => {
	const newest = rows.reduce((max, row) => {
		const latest = timestamp(row.latest_ts);
		return latest != null && (max == null || latest > max) ? latest : max;
	}, null as number | null);
	return sortLeagueSummaries(
		rows.map((row) => {
			const lastTraded = timestamp(row.last_traded_ts);
			return {
				league: row.league,
				latestTs: timestamp(row.latest_ts),
				traded: newest != null && lastTraded != null && lastTraded >= newest - STALE_LEAGUE_SECONDS
			};
		})
	);
};

const aggregateLeagues = async (realm: Realm): Promise<LeagueSummary[]> => {
	const result = await getPool().query<LeagueRow>(
		`WITH frontier AS (
		   SELECT MAX(latest_ts) AS newest FROM markets WHERE realm = $1
		 )
		 SELECT m.league,
		        MAX(m.latest_ts) AS latest_ts,
		        COALESCE(BOOL_OR(m.last_traded_ts >= frontier.newest - $2::int), false) AS traded
		 FROM markets m
		 CROSS JOIN frontier
		 WHERE m.realm = $1
		 GROUP BY m.league, frontier.newest
		 ORDER BY latest_ts DESC NULLS LAST, m.league`,
		[realm, STALE_LEAGUE_SECONDS]
	);
	return summariesFromAggregate(result.rows);
};

export const listLeagues = async (realm: Realm): Promise<LeagueSummary[]> => {
	const summary = await getPool().query<LeagueRow>(
		`SELECT league, latest_ts, last_traded_ts
		 FROM league_summary
		 WHERE realm = $1`,
		[realm]
	);
	if (summary.rows.length > 0) return summariesFromTable(summary.rows);

	const markets = await getPool().query<{ present: boolean }>(
		`SELECT EXISTS (SELECT 1 FROM markets WHERE realm = $1) AS present`,
		[realm]
	);
	if (markets.rows[0]?.present !== true) return [];
	return aggregateLeagues(realm);
};
