import { comparisonLookaheadSeconds, comparisonRanges, dayOffset } from "../src/lib/chart/comparisonRange.ts";
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Cookies } from '@sveltejs/kit';
import { safeParse } from 'valibot';
import { clearVisitorId } from '../src/lib/analytics/visitorCookie.server.ts';
import { cachedChartViewInput, initialMarketSeriesInput, marketSeriesInput, rangeError } from '../src/lib/chart/marketInput.ts';
import { MAX_SERIES_SPAN_SECONDS } from '../src/lib/common/seriesLimits.ts';
import { overviewCacheKey } from '../src/lib/overviewClientCache.ts';
import { overviewInputSchema, readOverviewInput } from '../src/lib/overviewPage.ts';

test('overview URL inputs distinguish the default category from all categories', () => {
	const defaults = readOverviewInput(new URL('https://example.test/'));
	const all = readOverviewInput(new URL('https://example.test/?category='));
	const filtered = readOverviewInput(new URL('https://example.test/?realm=poe2&league=Hardcore+Standard&sort=base&item=Metadata%2FItem&page=2'));

	assert.equal(defaults.category, null);
	assert.equal(all.category, '');
	assert.notEqual(overviewCacheKey(defaults), overviewCacheKey(all));
	assert.deepEqual(filtered, {
		realm: 'poe2', league: 'Hardcore Standard', category: null, sort: 'base', item: 'Metadata/Item', page: '2'
	});
	assert.ok(safeParse(overviewInputSchema, filtered).success);
	assert.equal(safeParse(overviewInputSchema, { ...filtered, page: 2 }).success, false);
});

test('series require a supported realm and safe integer bounds', () => {
	const range = { realm: 'pc', league: 'Standard', marketFile: 'base-quote', start: 100, end: 100 };
	assert.ok(safeParse(marketSeriesInput, range).success);
	for (const invalid of [
		{ realm: 'unknown' }, { league: '' }, { marketFile: '' },
		{ start: 1.5 }, { end: Infinity }, { end: Number.MAX_SAFE_INTEGER + 1 }
	]) {
		assert.equal(safeParse(marketSeriesInput, { ...range, ...invalid }).success, false);
	}

	assert.equal(rangeError(100, 100), undefined);
	assert.equal(rangeError(100, 100 + MAX_SERIES_SPAN_SECONDS), undefined);
	assert.match(rangeError(100, 99) ?? '', /Invalid timeframe/);
	assert.match(rangeError(100, 101 + MAX_SERIES_SPAN_SECONDS) ?? '', /90 days/);
});

test('chart analytics accept only a valid retry key when one is required or supplied', () => {
	const market = { realm: 'poe2', league: 'Standard', marketFile: 'base-quote' };
	const range = { ...market, start: 100, end: 200 };
	assert.ok(safeParse(initialMarketSeriesInput, range).success);
	assert.equal(safeParse(initialMarketSeriesInput, { ...range, retryKey: 'bad' }).success, false);
	assert.equal(safeParse(cachedChartViewInput, market).success, false);
	assert.ok(safeParse(cachedChartViewInput, { ...market, retryKey: 'a'.repeat(32) }).success);
	assert.equal(safeParse(cachedChartViewInput, { ...market, retryKey: 'A'.repeat(32) }).success, false);
});

test('visitor deletion targets the tracker path when the command receives no visitor cookie', () => {
	const get = () => undefined;
	const calls: Parameters<Cookies['delete']>[] = [];
	const cookies = { get, delete: (...args: Parameters<Cookies['delete']>) => { calls.push(args); } };

	clearVisitorId(cookies as Cookies, true);

	assert.deepEqual(calls, [['poe_view_id', { path: '/api/site-view', secure: true }]]);
});

test('comparison ranges align first UTC dates and preserve hours in a later preset', () => {
	const day = 86400;
	const mainFirst = 100 * day + 9 * 3600;
	const history = { league: 'Old', file: 'pair', first: day + 17 * 3600, last: 95 * day };
	const shift = dayOffset(mainFirst, history.first);
	assert.equal(history.first + shift, 100 * day + 17 * 3600);
	assert.deepEqual([...comparisonRanges(history, shift, [108 * day, 110 * day])], [[9 * day, 11 * day]]);
	assert.deepEqual([...comparisonRanges(history, shift, [0, day])], []);
	const chunks = [...comparisonRanges(history, shift, null)];
	assert.deepEqual(chunks, [
		[history.first, history.first + MAX_SERIES_SPAN_SECONDS],
		[history.first + MAX_SERIES_SPAN_SECONDS + 1, history.last]
	]);
});

test('comparison presets preload extra days on the aligned timeline', () => {
	const day = 86400;
	const history = { league: 'Old', file: 'pair', first: day, last: 200 * day };
	const shift = dayOffset(100 * day, history.first);
	const end = 150 * day;
	assert.deepEqual(
		(['1d', '1w', '1m', '3m'] as const).map(range =>
			[...comparisonRanges(history, shift, [end - day, end + comparisonLookaheadSeconds(range)])][0]
		),
		[[50 * day, 52 * day], [50 * day, 54 * day], [50 * day, 58 * day], [50 * day, 58 * day]]
	);
});

test('extending a comparison only requests uncovered history on either side', () => {
	const history = { league: 'Old', file: 'pair', first: 100, last: 900 };
	const covered: [number, number][] = [[300, 600]];
	assert.deepEqual([...comparisonRanges(history, 1000, [1300, 1700], covered)], [[601, 700]]);
	assert.deepEqual([...comparisonRanges(history, 1000, [1200, 1600], covered)], [[200, 299]]);
	assert.deepEqual([...comparisonRanges(history, 1000, [1200, 1850], covered)], [[200, 299], [601, 850]]);
	assert.deepEqual([...comparisonRanges(history, 1000, [1300, 1600], covered)], []);
});
