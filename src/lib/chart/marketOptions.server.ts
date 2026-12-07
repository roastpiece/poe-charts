import { getRequestEvent } from '$app/server';
import { activeLeagueSummaries, listLeagues, pickDefaultLeague } from '#lib/common/db/leagues.ts';
import { listMarkets } from '#lib/common/db/series.ts';
import type { Realm } from '#lib/common/realm.ts';
import { itemIconUrl, itemKey, itemLabel, loadItemNames, loadItemsByPath, type ItemDescription } from '#lib/items.ts';
import { cachedLeagueMarkets, cachedMarketOptions } from '#lib/serverCache.server.ts';
import { context, SpanStatusCode, trace, type Context, type Span } from '@opentelemetry/api';
import type { MarketOptions, MarketPairOption } from './types';

const tracer = trace.getTracer('poe-charts');

/** Keep the active span, or the remote-call span when that context is not active. */
const spanContext = (): Context => {
	if (trace.getActiveSpan()?.isRecording()) return context.active();
	try {
		const current = getRequestEvent().tracing.current;
		if (current.isRecording()) return trace.setSpan(context.active(), current);
	} catch {
		// Cache warming runs from server init, outside a request.
	}
	return context.active();
};

const withSpan = async <T>(name: string, run: (span: Span) => Promise<T> | T): Promise<T> =>
	tracer.startActiveSpan(name, {}, spanContext(), async (span) => {
		try {
			return await run(span);
		} catch (error) {
			span.recordException(error instanceof Error ? error : new Error(String(error)));
			span.setStatus({ code: SpanStatusCode.ERROR });
			throw error;
		} finally {
			span.end();
		}
	});

let emptyNames: Map<string, string> | null = null;

const namesByRealm = new Map<Realm, Map<string, string>>();

const getBaseItemsByPathLower = async (realm: Realm): Promise<Map<string, string>> => {
	const cached = namesByRealm.get(realm);
	if (cached) return cached;
	try {
		const names = await loadItemNames(realm);
		namesByRealm.set(realm, names);
		return names;
	} catch {
		emptyNames ??= new Map();
		namesByRealm.set(realm, emptyNames);
		return emptyNames;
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

const loadLeagueMarkets = (realm: Realm, league: string, latestTs: number | null): Promise<MarketPairOption[]> =>
	withSpan('loadLeagueMarkets', async (span) => {
		span.setAttribute('realm', realm);
		span.setAttribute('league', league);
		let cacheHit = true;
		const pairs = await cachedLeagueMarkets(realm, league, latestTs, async () => {
			cacheHit = false;
			const markets = await withSpan('loadLeagueMarkets.markets', async (child) => {
				const rows = await listMarkets(realm, league);
				child.setAttribute('market.count', rows.length);
				return rows;
			});
			const names = await withSpan('loadLeagueMarkets.names', () => getBaseItemsByPathLower(realm));
			const items = await withSpan('loadLeagueMarkets.items', () => loadItemsByPath(realm));
			const built = await withSpan('loadLeagueMarkets.pairs', (child) => {
				const mapped = markets.map((market) =>
					toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, names, items, realm)
				);
				child.setAttribute('market.count', mapped.length);
				return mapped;
			});
			return withSpan('loadLeagueMarkets.sort', (child) => {
				const sorted = built.toSorted((a, b) => a.label.localeCompare(b.label));
				child.setAttribute('market.count', sorted.length);
				return sorted;
			});
		});
		span.setAttribute('cache.hit', cacheHit);
		span.setAttribute('market.count', pairs.length);
		return pairs;
	});

const loadMarketOptionsUncached = async ({ realm, league: requestedLeague }: { realm: Realm; league?: string }): Promise<MarketOptions> => {
	const leagueSummaries = await withSpan('loadMarketOptions.leagues', () => listLeagues(realm));
	const leagues = leagueSummaries.map((entry) => ({
		name: entry.league,
		latest: entry.latestTs,
		traded: entry.traded
	}));

	const activeLeague =
		requestedLeague && leagues.some((entry) => entry.name === requestedLeague)
			? requestedLeague
			: pickDefaultLeague(activeLeagueSummaries(leagueSummaries));

	if (!activeLeague) {
		return { leagues: [], league: '', latest: null, marketPairs: [] };
	}

	const latest = leagueSummaries.find((entry) => entry.league === activeLeague)?.latestTs ?? null;
	const marketPairs = await loadLeagueMarkets(realm, activeLeague, latest);

	return {
		leagues,
		league: activeLeague,
		latest,
		marketPairs
	};
};

export const loadMarketOptions = ({ realm, league: requestedLeague }: { realm: Realm; league?: string }): Promise<MarketOptions> =>
	withSpan('loadMarketOptions', async (span) => {
		span.setAttribute('realm', realm);
		if (requestedLeague) span.setAttribute('league.requested', requestedLeague);
		let cacheHit = true;
		const result = await cachedMarketOptions(realm, requestedLeague, () => {
			cacheHit = false;
			return loadMarketOptionsUncached({ realm, league: requestedLeague });
		});
		span.setAttribute('cache.hit', cacheHit);
		span.setAttribute('league', result.league);
		span.setAttribute('market.count', result.marketPairs.length);
		return result;
	});
