import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath, type ItemDescription } from '../../items.ts';
import type { Realm } from '../realm.ts';
import { activeLeagueSummaries, listLeagues, pickDefaultLeague, type LeagueSummary } from './leagues.ts';
import { getPool } from './pool.ts';
import { listMarkets } from './series.ts';
import { createLogger } from '../logger.ts';

const log = createLogger('database');

type LeagueOption = {
	name: string;
	latest: number | null;
	traded: boolean;
};

type MarketPairOption = {
	value: string;
	label: string;
	base: { key: string; path: string; label: string; icon: string | null };
	quote: { key: string; path: string; label: string; icon: string | null };
};

type MarketOptions = {
	leagues: LeagueOption[];
	league: string;
	latest: number | null;
	marketPairs: MarketPairOption[];
};

const emptyOptions = (): MarketOptions => ({ leagues: [], league: '', latest: null, marketPairs: [] });

const leagueOptions = (summaries: LeagueSummary[]): LeagueOption[] =>
	summaries.map((entry) => ({
		name: entry.league,
		latest: entry.latestTs,
		traded: entry.traded
	}));

const resolveLeague = (summaries: LeagueSummary[], requestedLeague?: string): string | null => {
	const leagues = leagueOptions(summaries);
	if (requestedLeague && leagues.some((entry) => entry.name === requestedLeague)) return requestedLeague;
	const active = pickDefaultLeague(activeLeagueSummaries(summaries));
	return active || null;
};

const loadNames = async (realm: Realm): Promise<Map<string, string>> => {
	try {
		return await loadItemNames(realm);
	} catch {
		return new Map();
	}
};

const loadItems = async (realm: Realm): Promise<Map<string, ItemDescription>> => {
	try {
		return await loadItemsByPath(realm);
	} catch {
		return new Map();
	}
};

const toMarketPairOption = (
	fileKey: string,
	basePath: string,
	quotePath: string,
	names: Map<string, string>,
	items: Map<string, ItemDescription>,
	realm: Realm
): MarketPairOption => {
	const leftName = itemLabel(names, basePath, realm);
	const rightName = itemLabel(names, quotePath, realm);
	return {
		value: fileKey,
		label: `${leftName} / ${rightName}`,
		base: {
			key: itemKey(basePath),
			path: basePath,
			label: leftName,
			icon: itemIconUrl(items, basePath, realm)
		},
		quote: {
			key: itemKey(quotePath),
			path: quotePath,
			label: rightName,
			icon: itemIconUrl(items, quotePath, realm)
		}
	};
};

const buildPairs = async (
	realm: Realm,
	league: string,
	names: Map<string, string>,
	items: Map<string, ItemDescription>
): Promise<MarketPairOption[]> => {
	const markets = await listMarkets(realm, league);
	return markets
		.map((market) => toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, names, items, realm))
		.toSorted((a, b) => a.label.localeCompare(b.label));
};

const asBody = (value: unknown): Buffer | null => {
	if (value == null) return null;
	if (Buffer.isBuffer(value)) return value;
	if (value instanceof Uint8Array) return Buffer.from(value);
	if (typeof value === 'string') return Buffer.from(value);
	return null;
};

const storeBody = async (realm: Realm, league: string, body: Buffer): Promise<void> => {
	await getPool().query(
		`UPDATE league_summary
		 SET options_body = $3
		 WHERE realm = $1 AND league = $2`,
		[realm, league, body]
	);
};

const readBody = async (realm: Realm, league: string): Promise<Buffer | null> => {
	const result = await getPool().query<{ options_body: unknown }>(
		`SELECT options_body
		 FROM league_summary
		 WHERE realm = $1 AND league = $2`,
		[realm, league]
	);
	return asBody(result.rows[0]?.options_body);
};

/** Serialized chart options for one league. Builds and stores the body when the row has none yet. */
export const marketOptionsJson = async (realm: Realm, requestedLeague?: string): Promise<Buffer> => {
	const summaries = await listLeagues(realm);
	const leagues = leagueOptions(summaries);
	const league = resolveLeague(summaries, requestedLeague);
	if (!league) return Buffer.from(JSON.stringify(emptyOptions()));

	const stored = await readBody(realm, league);
	if (stored) return stored;

	const names = await loadNames(realm);
	const items = await loadItems(realm);
	const marketPairs = await buildPairs(realm, league, names, items);
	const latest = summaries.find((entry) => entry.league === league)?.latestTs ?? null;
	const body = Buffer.from(JSON.stringify({ leagues, league, latest, marketPairs } satisfies MarketOptions));
	await storeBody(realm, league, body);
	return body;
};

/** Replace every league's stored options after the summary timestamps are current. */
export const refreshMarketOptionBodies = async (realm: Realm): Promise<void> => {
	const summaries = await listLeagues(realm);
	if (summaries.length === 0) return;

	const leagues = leagueOptions(summaries);
	const names = await loadNames(realm);
	const items = await loadItems(realm);
	for (const entry of summaries) {
		const marketPairs = await buildPairs(realm, entry.league, names, items);
		const body = Buffer.from(
			JSON.stringify({
				leagues,
				league: entry.league,
				latest: entry.latestTs,
				marketPairs
			} satisfies MarketOptions)
		);
		await storeBody(realm, entry.league, body);
		log.info('market_options.stored', 'Stored market options', {
			realm, league: entry.league, pairCount: marketPairs.length, bytes: body.length
		});
	}
};
