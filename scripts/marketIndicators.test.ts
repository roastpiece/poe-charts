import assert from 'node:assert/strict';
import test from 'node:test';
import { downsampleSeries } from '../src/lib/chart/downsample.ts';
import {
	calculateMarketIndicator,
	rollingMedian,
	rollingRobustZScore
} from '../src/lib/chart/marketIndicators.ts';
import type { MarketIndicatorConfig, StockBar } from '../src/lib/chart/types.ts';

const config = (
	type: MarketIndicatorConfig['type'],
	patch: Partial<MarketIndicatorConfig> = {}
): MarketIndicatorConfig => ({
	id: 1,
	type,
	currency: 'both',
	normalization: 'raw',
	smoothing: 'none',
	length: 3,
	compareVolume: false,
	...patch
});

const bar = (time: number, patch: Partial<StockBar> = {}): StockBar => ({
	time: time as StockBar['time'],
	base: { low: 8, high: 12, midpoint: 10 },
	quote: { low: 18, high: 22, midpoint: 20 },
	baseVolume: 5,
	quoteVolume: 10,
	price: 2,
	...patch
});

test('coarse stock bars preserve envelopes, median state, and summed volume', () => {
	const result = downsampleSeries([], [], 3 * 3600, [
		bar(0),
		bar(3600, {
			base: { low: 4, high: 20, midpoint: 12 },
			baseVolume: 7
		}),
		bar(7200, {
			base: { low: 6, high: 16, midpoint: 11 },
			baseVolume: 9
		})
	]);

	assert.deepEqual(result.stocks[0].base, { low: 4, high: 20, midpoint: 11 });
	assert.equal(result.stocks[0].baseVolume, 21);
});

test('stock range uses log1p and preserves missing bars as whitespace', () => {
	const result = calculateMarketIndicator(
		[bar(0), bar(3600, { base: null })],
		config('stock-range', { currency: 'base' })
	);
	assert.deepEqual(result.baseRange[0], {
		time: 0,
		low: Math.log1p(8),
		high: Math.log1p(12),
		close: Math.log1p(10)
	});
	assert.deepEqual(result.baseRange[1], { time: 3600 });
});

test('activity is bounded and zero stock does not produce infinities', () => {
	const result = calculateMarketIndicator(
		[
			bar(0, {
				base: { low: 0, high: 0, midpoint: 0 },
				quote: { low: 0, high: 0, midpoint: 0 }
			})
		],
		config('stock-activity')
	);
	assert.equal(result.primary[0].value, 0);
});

test('depth is reversal invariant and imbalance changes sign', () => {
	const direct = bar(0);
	const reversed = bar(0, {
		base: direct.quote,
		quote: direct.base,
		baseVolume: direct.quoteVolume,
		quoteVolume: direct.baseVolume,
		price: 1 / direct.price!
	});

	const directDepth = calculateMarketIndicator([direct], config('depth-index')).primary[0].value;
	const reversedDepth = calculateMarketIndicator([reversed], config('depth-index')).primary[0].value;
	assert.equal(directDepth, reversedDepth);

	const directImbalance = calculateMarketIndicator([direct], config('stock-imbalance')).primary[0].value!;
	const reversedImbalance = calculateMarketIndicator([reversed], config('stock-imbalance')).primary[0].value!;
	assert.ok(Math.abs(directImbalance + reversedImbalance) < 1e-12);
});

test('turnover uses the geometric combination of both legs', () => {
	const result = calculateMarketIndicator([bar(0)], config('turnover'));
	assert.equal(result.primary[0].value, 0.5);
});

test('rolling calculations require a complete warm-up and do not bridge gaps', () => {
	assert.deepEqual(rollingMedian([1, 3, 2, null, 8, 9, 10], 3), [
		null,
		null,
		2,
		null,
		null,
		null,
		9
	]);
	const z = rollingRobustZScore([1, 2, 3], 3);
	assert.deepEqual(z.slice(0, 2), [null, null]);
	assert.ok(z[2] != null && z[2] > 0);
});
