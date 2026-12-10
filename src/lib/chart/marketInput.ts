import { REALMS } from '#lib/common/realm.ts';
import { MAX_SERIES_SPAN_SECONDS } from '#lib/common/seriesLimits.ts';
import * as v from 'valibot';

const realm = v.picklist(REALMS);
const identity = { realm, league: v.pipe(v.string(), v.nonEmpty()), marketFile: v.pipe(v.string(), v.nonEmpty()) };
const unixSecond = v.pipe(v.number(), v.safeInteger());
const range = { ...identity, start: unixSecond, end: unixSecond };

export const marketSeriesInput = v.object(range);

export type MarketSeriesInput = v.InferOutput<typeof marketSeriesInput>;

export function rangeError(start: number, end: number): string | undefined {
	if (start > end) return 'Invalid timeframe: `start` must be less than or equal to `end`.';
	if (end - start > MAX_SERIES_SPAN_SECONDS) return 'Range cannot be longer than 90 days.';
}

export const pairHistoryInput = v.object({ realm, base: v.pipe(v.string(), v.nonEmpty()), quote: v.pipe(v.string(), v.nonEmpty()) });

export const SIDEBAR_RATE_BATCH_SIZE = 100;
export const sidebarRatesInput = v.object({
	realm,
	league: identity.league,
	fileKeys: v.pipe(v.array(identity.marketFile), v.maxLength(SIDEBAR_RATE_BATCH_SIZE))
});
export const sidebarRelatedInput = v.object({
	...identity,
	sort: v.picklist(['base', 'quote', 'divine'])
});

export type SidebarPairRate = { fileKey: string; baseItem: string; rate: number | null };
