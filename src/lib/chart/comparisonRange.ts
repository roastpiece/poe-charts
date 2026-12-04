import { MAX_SERIES_SPAN_SECONDS } from '../common/seriesLimits.ts';
import type { PairHistory } from './types';

export const dayOffset = (mainFirst: number, first: number) =>
	(Math.floor(mainFirst / 86400) - Math.floor(first / 86400)) * 86400;

export function* comparisonRanges(history: PairHistory, offset: number, window: [number, number] | null) {
	const first = window ? Math.max(history.first, window[0] - offset) : history.first;
	const last = window ? Math.min(history.last, window[1] - offset) : history.last;
	for (let start = first; start <= last;) {
		const end = Math.min(last, start + MAX_SERIES_SPAN_SECONDS);
		yield [start, end] as const;
		start = end + 1;
	}
}
