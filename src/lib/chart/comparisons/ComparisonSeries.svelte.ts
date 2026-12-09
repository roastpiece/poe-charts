import type { Realm } from '#lib/common/realm.ts';
import { comparisonRanges } from '#lib/chart/comparisonRange.ts';
import { mergeRanges, type CoveredRange } from '#lib/chart/seriesCache.ts';
import { SeriesLoader } from '#lib/chart/seriesLoad.ts';
import type { MarketSeriesEntry, PairHistory } from '#lib/chart/types.ts';

export class ComparisonSeries {
	entries = $state.raw<MarketSeriesEntry[]>([]);
	error = $state('');
	loading = $state(false);
	forwardStop = $state.raw<{ end: number; latest: number }>();

	private loader = new SeriesLoader();
	private covered: CoveredRange[] = [];
	private checkedThrough: number | undefined;
	private requestKey: string | undefined;

	constructor(readonly realm: Realm, readonly file: string, readonly offset: number) {}

	update(history: PairHistory, window: [number, number] | null) {
		const stop = this.forwardStop;
		const target: [number, number] | null = window && stop && history.last <= stop.latest
			? [window[0], Math.min(window[1], stop.end)] : window;
		const key = JSON.stringify([history.first, history.last, target]);
		if (key === this.requestKey) return;
		this.requestKey = key;
		const version = this.loader.bump();
		const ranges = [...comparisonRanges(history, this.offset, target, this.covered)];
		this.loading = ranges.length > 0;
		this.error = '';
		void this.fetch(history, target, ranges, version);
	}

	dispose() {
		this.loader.bump();
	}

	private async fetch(history: PairHistory, window: [number, number] | null, ranges: readonly (readonly [number, number])[], version: number) {
		try {
			for (const [start, end] of ranges) {
				const result = await this.loader.fetchRange(this.realm, history.league, this.file, history.last,
					start, end, { currentRequestVersion: version }, {
						onError: (message) => { this.error = message; },
						onPublish: () => {}
					});
				if (!result || version !== this.loader.requestVersion) return;
				this.covered = mergeRanges([...this.covered, [start, end]]);
			}
			// Preserve the array identity when a revised bound needs no additional data.
			if (ranges.length) {
				this.entries = Array.from(this.loader.entries.values(), (entry) =>
					({ ...entry, timestamp: entry.timestamp + this.offset }));
			}
			if (!window) return;

			const previousEnd = this.checkedThrough;
			const requestedEnd = window[1] - this.offset;
			this.checkedThrough = Math.max(previousEnd ?? requestedEnd, requestedEnd);
			if (previousEnd != null && ranges.some(([, end]) => end > previousEnd) &&
				!this.entries.some((entry) => entry.timestamp > previousEnd + this.offset)) {
				this.forwardStop = { end: previousEnd + this.offset, latest: history.last };
			}
		} finally {
			if (version === this.loader.requestVersion) this.loading = false;
		}
	}
}
