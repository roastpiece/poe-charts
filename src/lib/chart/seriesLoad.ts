import type { Realm } from '#lib/common/realm.ts';
import { isHttpError } from '@sveltejs/kit';
import { getMarketSeries, loadInitialMarketSeries, recordCachedChartView } from './market.remote';
import type { MarketSeriesInput } from './marketInput';
import { lookupSeries, storeSeriesRange } from './seriesCache';
import type { MarketSeriesEntry } from './types';

export const AUTO_LOAD_MARGIN_SECONDS = 12 * 3600;
export const MIN_AUTO_LOAD_CHUNK_SECONDS = 24 * 3600;

export type SeriesPublish = {
	baseItem: string;
	quoteItem: string;
	league: string;
	fitContent: boolean;
};

async function withTransportRetry<T>(run: () => Promise<T>, retry: boolean): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (isHttpError(error) || !retry) throw error;
		return run();
	}
}

async function requestInitialSeries(range: MarketSeriesInput, retryKey?: string) {
	try {
		return await withTransportRetry(() => loadInitialMarketSeries({ ...range, retryKey }), Boolean(retryKey));
	} catch (error) {
		if (isHttpError(error)) throw error;
		return null;
	}
}

async function readGap(range: MarketSeriesInput) {
	const query = getMarketSeries(range);
	// IndexedDB has already reported a gap. Refresh any retained result for that range.
	if (query.ready || query.error) await query.refresh();
	return await query;
}

export class SeriesLoader {
	readonly entries = new Map<number, MarketSeriesEntry>();
	requestVersion = 0;
	private readonly inFlightRanges = new Set<string>();
	private initialRequestVersion: number | undefined;

	bump(): number {
		this.requestVersion += 1;
		return this.requestVersion;
	}

	resetEntries(): void {
		this.entries.clear();
	}

	async fetchRange(
		realm: Realm,
		league: string,
		marketFile: string,
		leagueLatest: number | null,
		start: number,
		end: number,
		options: { fitContent?: boolean; currentRequestVersion: number; initial?: boolean; initialRetryKey?: string },
		hooks: {
			onError: (message: string) => void;
			onPublish: (publish: SeriesPublish) => void;
		}
	): Promise<'data' | 'empty' | false> {
		if (!marketFile) return false;
		if (start > end) return false;
		if (options.currentRequestVersion !== this.requestVersion) return false;

		const requestRealm = realm;
		const requestLeague = league;
		const requestMarketFile = marketFile;
		const requestLeagueLatest = leagueLatest;
		const rangeKey = `${requestRealm}:${requestLeague}:${requestMarketFile}:${start}:${end}:${options.currentRequestVersion}`;
		if (this.inFlightRanges.has(rangeKey)) return false;
		this.inFlightRanges.add(rangeKey);

		const stillCurrent = () => options.currentRequestVersion === this.requestVersion;
		let baseItem = '';
		let quoteItem = '';

		const publish = () => {
			if (!stillCurrent()) return;
			hooks.onPublish({
				baseItem,
				quoteItem,
				league: requestLeague,
				fitContent: Boolean(options.fitContent)
			});
		};

		try {
			const hit = await lookupSeries(requestRealm, requestLeague, requestMarketFile, start, end).catch(() => null);
			const gaps = hit?.gaps ?? [[start, end] as [number, number]];
			baseItem = hit?.baseItem ?? '';
			quoteItem = hit?.quoteItem ?? '';
			let hasData = Boolean(hit?.entries.length);

			if (stillCurrent() && hit) {
				for (const entry of hit.entries) this.entries.set(entry.timestamp, entry);
			}

			const market = { realm: requestRealm, league: requestLeague, marketFile: requestMarketFile };
			let useInitialCommand = Boolean(options.initialRetryKey) ||
				(Boolean(options.initial) && this.initialRequestVersion !== options.currentRequestVersion);
			let initialRangeHadData = false;

			for (const [gapStart, gapEnd] of gaps) {
				if (!stillCurrent()) return false;
				const range = { ...market, start: gapStart, end: gapEnd };
				if (useInitialCommand) this.initialRequestVersion = options.currentRequestVersion;
				const initial = useInitialCommand ? await requestInitialSeries(range, options.initialRetryKey) : null;
				useInitialCommand = false;
				const payload = initial ?? await readGap(range);

				if (initial) initialRangeHadData = initial.data.length > 0;
				hasData ||= payload.data.length > 0;
				const [pairBase, pairQuote] = payload.marketPair;
				if (pairBase && pairQuote) {
					baseItem = pairBase;
					quoteItem = pairQuote;
					await storeSeriesRange({
						realm: requestRealm,
						league: requestLeague,
						marketFile: requestMarketFile,
						baseItem: pairBase,
						quoteItem: pairQuote,
						start: gapStart,
						end: gapEnd,
						leagueLatest: requestLeagueLatest,
						entries: payload.data
					});
				}

				if (stillCurrent()) {
					for (const entry of payload.data) this.entries.set(entry.timestamp, entry);
				}
			}

			if (!stillCurrent()) return false;
			const retryKey = options.initialRetryKey;
			if (retryKey && !initialRangeHadData && this.entries.size > 0) {
				void withTransportRetry(() => recordCachedChartView({ ...market, retryKey }), true).catch(() => {});
			}
			publish();
			return hasData ? 'data' : 'empty';
		} catch (error) {
			if (stillCurrent()) {
				const expected = isHttpError(error, 400) || isHttpError(error, 404);
				hooks.onError(expected ? error.body.message : 'Request failed.');
				if (expected) publish();
			}
			return false;
		} finally {
			this.inFlightRanges.delete(rangeKey);
		}
	}
}
