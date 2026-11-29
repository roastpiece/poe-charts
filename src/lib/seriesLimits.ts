/** Matches the 3 month chart preset. A wider `/api/market-series` span is rejected. */
export const MAX_SERIES_SPAN_SECONDS = 24 * 90 * 3600;

/** One more row than this means the range is too dense to return. */
export const MAX_SERIES_TICKS = 20_000;
