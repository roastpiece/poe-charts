import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath, type ItemDescription } from '../../items.ts';
import type { Realm } from '../realm.ts';
import { activeLeagueSummaries, listLeagues, pickDefaultLeague, type LeagueSummary } from './leagues.ts';
import { query } from './pool.ts';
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

const resolveLeague = (summaries: LeagueSummary[], requestedLeague?: string): LeagueSummary | undefined => {
	const requested = requestedLeague ? summaries.find((entry) => entry.league === requestedLeague) : undefined;
	if (requested) return requested;
	const active = pickDefaultLeague(activeLeagueSummaries(summaries));
	return active ? summaries.find((entry) => entry.league === active) : undefined;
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

const encoder = new TextEncoder();

const buildOptions = async (
	realm: Realm,
	leagues: LeagueOption[],
	summary: LeagueSummary,
	names: Map<string, string>,
	items: Map<string, ItemDescription>
): Promise<MarketOptions> => {
	const { league, latestTs: latest } = summary;
	const marketPairs = await buildPairs(realm, league, names, items);
	return { leagues, league, latest, marketPairs };
};

const asBody = (value: unknown): Uint8Array<ArrayBuffer> | null => {
	if (value == null) return null;
	if (value instanceof Uint8Array) return new Uint8Array(value);
	if (typeof value === 'string') return encoder.encode(value);
	return null;
};

const storeBody = async (realm: Realm, league: string, body: Uint8Array<ArrayBuffer>): Promise<void> => {
	await query(
		`UPDATE league_summary
		 SET options_body = $3
		 WHERE realm = $1 AND league = $2`,
		[realm, league, body]
	);
};

const readBody = async (realm: Realm, league: string): Promise<Uint8Array<ArrayBuffer> | null> => {
	const result = await query<{ options_body: unknown }>(
		`SELECT options_body
		 FROM league_summary
		 WHERE realm = $1 AND league = $2`,
		[realm, league]
	);
	return asBody(result[0]?.options_body);
};

/** Use the published chart options when available, with a read-only fallback. */
export const marketOptionsJson = async (
	realm: Realm,
	requestedLeague?: string
): Promise<{ body: Uint8Array<ArrayBuffer>; published: boolean }> => {
	const summaries = await listLeagues(realm);
	const summary = resolveLeague(summaries, requestedLeague);
	if (!summary) return { body: encoder.encode(JSON.stringify(emptyOptions())), published: false };

	const stored = await readBody(realm, summary.league);
	if (stored) return { body: stored, published: true };

	const names = await loadNames(realm);
	const items = await loadItems(realm);
	const options = await buildOptions(realm, leagueOptions(summaries), summary, names, items);
	return { body: encoder.encode(JSON.stringify(options)), published: false };
};

/** Replace every league's stored options after the summary timestamps are current. */
export const refreshMarketOptionBodies = async (realm: Realm): Promise<void> => {
	const summaries = await listLeagues(realm);
	if (summaries.length === 0) return;

	const leagues = leagueOptions(summaries);
	const names = await loadNames(realm);
	const items = await loadItems(realm);
	for (const entry of summaries) {
		const options = await buildOptions(realm, leagues, entry, names, items);
		const body = encoder.encode(JSON.stringify(options));
		await storeBody(realm, entry.league, body);
		log.info('market_options.stored', 'Stored market options', {
			realm, league: entry.league, pairCount: options.marketPairs.length, bytes: body.length
		});
	}
};
