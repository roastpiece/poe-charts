import { MAX_SERIES_SPAN_SECONDS } from '../common/seriesLimits.ts';
import type { RangeValue } from './ranges';
import { uncovered, type CoveredRange } from './seriesCache.ts';
import type { PairHistory } from './types';

export const comparisonLookaheadSeconds = (range: Exclude<RangeValue, 'all'>): number => {
	const days = range === '1d' ? 1 : range === '1w' ? 3 : 7;
	return days * 86400;
};

export const dayOffset = (mainFirst: number, first: number) =>
	(Math.floor(mainFirst / 86400) - Math.floor(first / 86400)) * 86400;

export function* comparisonRanges(
	history: Pick<PairHistory, 'first' | 'last'>,
	offset: number,
	window: [number, number] | null,
	covered: CoveredRange[] = []
) {
	const first = window ? Math.max(history.first, window[0] - offset) : history.first;
	const last = window ? Math.min(history.last, window[1] - offset) : history.last;
	for (const [gapStart, gapEnd] of uncovered(covered, first, last)) {
		for (let start = gapStart; start <= gapEnd;) {
			const end = Math.min(gapEnd, start + MAX_SERIES_SPAN_SECONDS);
			yield [start, end] as const;
			start = end + 1;
		}
	}
}
