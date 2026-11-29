import { isHardcoreLeague, isPrivateLeague, isStandardLeague } from '../leagueNames.ts';
import { getPool } from './pool.ts';

export { isHardcoreLeague, isPrivateLeague, isStandardLeague };

const PERMANENT_LEAGUES = new Set(['standard', 'hardcore', 'ruthless', 'hardcore ruthless']);

const isPermanentLeague = (league: string): boolean => PERMANENT_LEAGUES.has(league.toLowerCase());

export type LeagueSummary = {
	league: string;
	latestTs: number | null;
	/** True when a tick inside the freshness window has traded volume. */
	traded: boolean;
};

/** How far a league's newest tick can sit behind the freshest tick before the overview drops it. */
export const STALE_LEAGUE_SECONDS = 24 * 60 * 60;

export const pickDefaultLeague = (leagues: LeagueSummary[]): string => {
	if (leagues.length === 0) return '';

	const newestTs = leagues[0]?.latestTs ?? null;
	const atNewest = leagues.filter((entry) => entry.latestTs === newestTs);
	const softcore = atNewest.filter((entry) => !isHardcoreLeague(entry.league));
	const challenge = softcore.filter((entry) => !isStandardLeague(entry.league));
	return challenge[0]?.league ?? softcore[0]?.league ?? leagues[0].league;
};

type LeagueVariant = 'normal' | 'hardcore' | 'ruthless' | 'hc-ruthless';

const LEAGUE_VARIANT_ORDER: LeagueVariant[] = ['normal', 'hardcore', 'ruthless', 'hc-ruthless'];

const leagueVariant = (league: string): { base: string; variant: LeagueVariant } => {
	const hcRuthless =
		league.match(/^HC Ruthless\s+(.+)$/i) ??
		league.match(/^HC R\s+(.+)$/i) ??
		league.match(/^Hardcore Ruthless\s+(.+)$/i);
	if (hcRuthless?.[1]) return { base: hcRuthless[1], variant: 'hc-ruthless' };

	const ruthless = league.match(/^Ruthless\s+(.+)$/i);
	if (ruthless?.[1]) return { base: ruthless[1], variant: 'ruthless' };

	const hardcore = league.match(/^Hardcore\s+(.+)$/i) ?? league.match(/^HC\s+(.+)$/i);
	if (hardcore?.[1]) return { base: hardcore[1], variant: 'hardcore' };

	return { base: league, variant: 'normal' };
};

const freshestLeague = (leagues: LeagueSummary[]): LeagueSummary | null => {
	let best: LeagueSummary | null = null;
	for (const entry of leagues) {
		const ts = entry.latestTs ?? Number.NEGATIVE_INFINITY;
		const bestTs = best?.latestTs ?? Number.NEGATIVE_INFINITY;
		if (!best || ts > bestTs) best = entry;
	}
	return best;
};

export const activeLeagueSummaries = (
	leagues: LeagueSummary[],
	nowSeconds = Math.floor(Date.now() / 1000)
): LeagueSummary[] => {
	const newest = leagues.reduce((max, entry) => Math.max(max, entry.latestTs ?? 0), 0);
	const frontier = Math.min(nowSeconds, newest);
	const fresh = leagues.filter(
		(entry) =>
			entry.latestTs != null &&
			entry.traded &&
			frontier - entry.latestTs <= STALE_LEAGUE_SECONDS
	);
	const current = freshestLeague(fresh.filter((entry) => !isPermanentLeague(entry.league)));
	if (!current) return fresh.filter((entry) => isPermanentLeague(entry.league));

	const base = leagueVariant(current.league).base.toLowerCase();
	return fresh.filter(
		(entry) => isPermanentLeague(entry.league) || leagueVariant(entry.league).base.toLowerCase() === base
	);
};

export const sortLeagueSummaries = (leagues: LeagueSummary[]): LeagueSummary[] => {
	const byFreshness = [...leagues].sort((a, b) => {
		const aTs = a.latestTs ?? Number.NEGATIVE_INFINITY;
		const bTs = b.latestTs ?? Number.NEGATIVE_INFINITY;
		if (aTs !== bTs) return bTs - aTs;
		return a.league.localeCompare(b.league);
	});

	const defaultName = pickDefaultLeague(byFreshness);
	const parsedDefault = leagueVariant(defaultName);
	if (!defaultName || parsedDefault.variant !== 'normal' || isStandardLeague(defaultName)) {
		return byFreshness;
	}

	const defaults = new Map<LeagueVariant, LeagueSummary>();
	const rest: LeagueSummary[] = [];
	for (const entry of byFreshness) {
		const parsed = leagueVariant(entry.league);
		if (parsed.base.toLowerCase() === parsedDefault.base.toLowerCase() && !defaults.has(parsed.variant)) {
			defaults.set(parsed.variant, entry);
			continue;
		}
		rest.push(entry);
	}

	const orderedDefaults = LEAGUE_VARIANT_ORDER.flatMap((variant) => {
		const entry = defaults.get(variant);
		return entry ? [entry] : [];
	});
	return [...orderedDefaults, ...rest];
};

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
