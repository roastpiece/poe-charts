import { REALMS } from '#lib/common/realm.ts';
import { MAX_SERIES_SPAN_SECONDS } from '#lib/common/seriesLimits.ts';
import * as v from 'valibot';

const realm = v.picklist(REALMS);
const identity = { realm, league: v.pipe(v.string(), v.nonEmpty()), marketFile: v.pipe(v.string(), v.nonEmpty()) };
const unixSecond = v.pipe(v.number(), v.safeInteger());
const range = { ...identity, start: unixSecond, end: unixSecond };
const retryKey = v.pipe(v.string(), v.regex(/^[0-9a-f]{32}$/));

export const marketOptionsInput = v.object({ realm, league: v.optional(v.string()) });
export const marketSeriesInput = v.object(range);
export const initialMarketSeriesInput = v.object({ ...range, retryKey: v.optional(retryKey) });
export const cachedChartViewInput = v.object({ ...identity, retryKey });

export type MarketSeriesInput = v.InferOutput<typeof marketSeriesInput>;

export function rangeError(start: number, end: number): string | undefined {
	if (start > end) return 'Invalid timeframe: `start` must be less than or equal to `end`.';
	if (end - start > MAX_SERIES_SPAN_SECONDS) return 'Range cannot be longer than 90 days.';
}

export const pairHistoryInput = v.object({ realm, base: v.pipe(v.string(), v.nonEmpty()), quote: v.pipe(v.string(), v.nonEmpty()) });
