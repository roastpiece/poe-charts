import { STALE_LEAGUE_SECONDS, sortLeagueSummaries, type LeagueSummary } from '../leagueSummaries.ts';
import { getPool } from './pool.ts';

export { isHardcoreLeague, isPrivateLeague, isStandardLeague } from '../leagueNames.ts';
export {
	STALE_LEAGUE_SECONDS,
	activeLeagueSummaries,
	pickDefaultLeague,
	sortLeagueSummaries,
	type LeagueSummary
} from '../leagueSummaries.ts';

export const listLeagues = async (): Promise<LeagueSummary[]> => {
	const result = await getPool().query<{
		league: string;
		latest_ts: string | number | null;
		traded: boolean | null;
	}>(
		`WITH frontier AS (
		   SELECT MAX(latest_ts) AS newest FROM markets
		 )
		 SELECT m.league,
		        MAX(m.latest_ts) AS latest_ts,
		        COALESCE(BOOL_OR(m.last_traded_ts >= frontier.newest - $1::int), false) AS traded
		 FROM markets m
		 CROSS JOIN frontier
		 GROUP BY m.league, frontier.newest
		 ORDER BY latest_ts DESC NULLS LAST, m.league`,
		[STALE_LEAGUE_SECONDS]
	);
	const summaries = result.rows.map((row) => {
		const latestTs = row.latest_ts == null ? null : Number(row.latest_ts);
		return {
			league: row.league,
			latestTs: latestTs != null && Number.isFinite(latestTs) ? latestTs : null,
			traded: row.traded === true
		};
	});
	return sortLeagueSummaries(summaries);
};
