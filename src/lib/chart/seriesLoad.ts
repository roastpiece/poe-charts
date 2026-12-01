import type { Realm } from '$lib/common/realm';
import { lookupSeries, storeSeriesRange } from './seriesCache';
import type { ApiResult, MarketSeriesEntry } from './types';

export const AUTO_LOAD_MARGIN_SECONDS = 12 * 3600;
export const MIN_AUTO_LOAD_CHUNK_SECONDS = 24 * 3600;

export type SeriesPublish = {
	baseItem: string;
	quoteItem: string;
	league: string;
	fitContent: boolean;
};

export class SeriesLoader {
	readonly entries = new Map<number, MarketSeriesEntry>();
	requestVersion = 0;
	private readonly inFlightRanges = new Set<string>();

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
		options: { fitContent?: boolean; currentRequestVersion: number },
		hooks: {
			onError: (message: string) => void;
			onPublish: (publish: SeriesPublish) => void;
		}
	): Promise<boolean> {
		if (!marketFile) return false;
		if (start > end) return false;
		if (options.currentRequestVersion !== this.requestVersion) return false;

		const requestRealm = realm;
		const requestLeague = league;
		const requestMarketFile = marketFile;
		const requestLeagueLatest = leagueLatest;
		const rangeKey = `${requestRealm}:${requestLeague}:${requestMarketFile}:${start}:${end}`;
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

			if (stillCurrent() && hit) {
				for (const entry of hit.entries) this.entries.set(entry.timestamp, entry);
			}

			for (const [gapStart, gapEnd] of gaps) {
				const query = new URLSearchParams({
					realm: requestRealm,
					league: requestLeague,
					marketFile: requestMarketFile,
					start: String(gapStart),
					end: String(gapEnd)
				});

				const response = await fetch(`/api/market-series?${query.toString()}`);
				const payload = (await response.json()) as ApiResult;

				if (!response.ok) {
					if (stillCurrent()) {
						hooks.onError(payload.error ?? 'Request failed.');
						publish();
					}
					return false;
				}

				const pairBase = payload.marketPair?.[0] ?? '';
				const pairQuote = payload.marketPair?.[1] ?? '';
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
						entries: payload.data ?? []
					});
				}

				if (stillCurrent()) {
					for (const entry of payload.data ?? []) this.entries.set(entry.timestamp, entry);
				}
			}

			if (!stillCurrent()) return false;
			publish();
			return true;
		} finally {
			this.inFlightRanges.delete(rangeKey);
		}
	}
}
