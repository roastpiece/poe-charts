import { comparisonLookaheadSeconds, comparisonRanges, dayOffset } from "../src/lib/chart/comparisonRange.ts";
import { expect, test } from 'bun:test';
import type { Cookies } from '@sveltejs/kit';
import { safeParse } from 'valibot';
import { clearVisitorId, readOrCreateVisitorId } from '../src/lib/analytics/visitorCookie.server.ts';
import { cachedChartViewInput, initialMarketSeriesInput, marketSeriesInput, rangeError } from '../src/lib/chart/marketInput.ts';
import { MAX_SERIES_SPAN_SECONDS } from '../src/lib/common/seriesLimits.ts';
import { overviewCacheKey } from '../src/lib/overviewClientCache.ts';
import { overviewInputSchema, readOverviewInput } from '../src/lib/overviewPage.ts';

test('overview URL inputs distinguish the default category from all categories', () => {
	const defaults = readOverviewInput(new URL('https://example.test/'));
	const all = readOverviewInput(new URL('https://example.test/?category='));
	const filtered = readOverviewInput(new URL('https://example.test/?realm=poe2&league=Hardcore+Standard&sort=base&item=Metadata%2FItem&page=2'));

	expect(defaults.category).toBe(null);
	expect(all.category).toBe('');
	expect(overviewCacheKey(defaults)).not.toBe(overviewCacheKey(all));
	expect(filtered).toEqual({
		realm: 'poe2', league: 'Hardcore Standard', category: null, sort: 'base', item: 'Metadata/Item', page: '2'
	});
	expect(safeParse(overviewInputSchema, filtered).success).toBeTruthy();
	expect(safeParse(overviewInputSchema, { ...filtered, page: 2 }).success).toBe(false);
});

test('series require a supported realm and safe integer bounds', () => {
	const range = { realm: 'pc', league: 'Standard', marketFile: 'base-quote', start: 100, end: 100 };
	expect(safeParse(marketSeriesInput, range).success).toBeTruthy();
	for (const invalid of [
		{ realm: 'unknown' }, { league: '' }, { marketFile: '' },
		{ start: 1.5 }, { end: Infinity }, { end: Number.MAX_SAFE_INTEGER + 1 }
	]) {
		expect(safeParse(marketSeriesInput, { ...range, ...invalid }).success).toBe(false);
	}

	expect(rangeError(100, 100)).toBe(undefined);
	expect(rangeError(100, 100 + MAX_SERIES_SPAN_SECONDS)).toBe(undefined);
	expect(rangeError(100, 99) ?? '').toMatch(/Invalid timeframe/);
	expect(rangeError(100, 101 + MAX_SERIES_SPAN_SECONDS) ?? '').toMatch(/90 days/);
});

test('chart analytics accept only a valid retry key when one is required or supplied', () => {
	const market = { realm: 'poe2', league: 'Standard', marketFile: 'base-quote' };
	const range = { ...market, start: 100, end: 200 };
	expect(safeParse(initialMarketSeriesInput, range).success).toBeTruthy();
	expect(safeParse(initialMarketSeriesInput, { ...range, retryKey: 'bad' }).success).toBe(false);
	expect(safeParse(cachedChartViewInput, market).success).toBe(false);
	expect(safeParse(cachedChartViewInput, { ...market, retryKey: 'a'.repeat(32) }).success).toBeTruthy();
	expect(safeParse(cachedChartViewInput, { ...market, retryKey: 'A'.repeat(32) }).success).toBe(false);
});

test('visitor deletion targets the tracker path when the command receives no visitor cookie', () => {
	const get = () => undefined;
	const calls: Parameters<Cookies['delete']>[] = [];
	const cookies = { get, delete: (...args: Parameters<Cookies['delete']>) => { calls.push(args); } };

	clearVisitorId(cookies, true);

	expect(calls).toEqual([['poe_view_id', { path: '/api/site-view', secure: true }]]);
});

test('visitor IDs keep their cookie format and reuse a valid existing ID', () => {
	const calls: Parameters<Cookies['set']>[] = [];
	let stored: string | undefined;
	const cookies = {
		get: () => stored,
		set: (...args: Parameters<Cookies['set']>) => {
			calls.push(args);
			stored = args[1];
		}
	};

	const id = readOrCreateVisitorId(cookies, true);
	expect(id).toMatch(/^[a-f0-9]{16}$/);
	expect(calls).toEqual([['poe_view_id', id, {
		path: '/api/site-view', httpOnly: true, sameSite: 'lax', secure: true, maxAge: 90 * 24 * 60 * 60
	}]]);
	expect(readOrCreateVisitorId(cookies, true)).toBe(id);
	expect(calls).toHaveLength(1);
});

test('comparison ranges align first UTC dates and preserve hours in a later preset', () => {
	const day = 86400;
	const mainFirst = 100 * day + 9 * 3600;
	const history = { league: 'Old', file: 'pair', first: day + 17 * 3600, last: 95 * day };
	const shift = dayOffset(mainFirst, history.first);
	expect(history.first + shift).toBe(100 * day + 17 * 3600);
	expect([...comparisonRanges(history, shift, [108 * day, 110 * day])]).toEqual([[9 * day, 11 * day]]);
	expect([...comparisonRanges(history, shift, [0, day])]).toEqual([]);
	const chunks = [...comparisonRanges(history, shift, null)];
	expect(chunks).toEqual([
		[history.first, history.first + MAX_SERIES_SPAN_SECONDS],
		[history.first + MAX_SERIES_SPAN_SECONDS + 1, history.last]
	]);
});

test('comparison presets preload extra days on the aligned timeline', () => {
	const day = 86400;
	const history = { league: 'Old', file: 'pair', first: day, last: 200 * day };
	const shift = dayOffset(100 * day, history.first);
	const end = 150 * day;
	expect((['1d', '1w', '1m', '3m'] as const).map(range =>
			[...comparisonRanges(history, shift, [end - day, end + comparisonLookaheadSeconds(range)])][0]
		)).toEqual([[50 * day, 52 * day], [50 * day, 54 * day], [50 * day, 58 * day], [50 * day, 58 * day]]);
});

test('extending a comparison only requests uncovered history on either side', () => {
	const history = { league: 'Old', file: 'pair', first: 100, last: 900 };
	const covered: [number, number][] = [[300, 600]];
	expect([...comparisonRanges(history, 1000, [1300, 1700], covered)]).toEqual([[601, 700]]);
	expect([...comparisonRanges(history, 1000, [1200, 1600], covered)]).toEqual([[200, 299]]);
	expect([...comparisonRanges(history, 1000, [1200, 1850], covered)]).toEqual([[200, 299], [601, 850]]);
	expect([...comparisonRanges(history, 1000, [1300, 1600], covered)]).toEqual([]);
});
