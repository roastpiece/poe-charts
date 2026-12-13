import { expect, test } from 'bun:test';
import { TickMarkType, type LogicalRange, type Time, type TimePointIndex, type UTCTimestamp } from 'lightweight-charts';
import { buildChartSeries, buildRangeLineData } from '#lib/chart/candles.ts';
import { createSeriesDataUpdater } from '#lib/chart/plot/seriesData.ts';
import { preserveTimeViewport } from '#lib/chart/plot/viewport.ts';
import type { CandlePoint, MarketSeriesEntry, VolumePoint } from '#lib/chart/types.ts';
import { createChartTickFormatter, createChartTimeFormatter } from '#lib/chart/utils.ts';
import { CHAOS_ORB, DIVINE_ORB, displayedMarketBase, marketQuoteRate } from '#lib/common/marketQuote.ts';
import { formatChartPrice } from '#lib/marketFormat.ts';

const time = (seconds: number) => seconds as UTCTimestamp;

test('chart price labels include reciprocals for positive rates below one', () => {
	expect(formatChartPrice(0.0001)).toBe("0.0001 (1 / 10'000)");
	expect(formatChartPrice(0.003)).toBe('0.003 (1 / 333.3)');
	expect(formatChartPrice(0.5)).toBe('0.5 (1 / 2)');
	expect(formatChartPrice(1)).toBe('1');
	expect(formatChartPrice(1.25)).toBe('1.25');
	expect(formatChartPrice(0)).toBe('0');
});

test('axis and crosshair display the same timezone across a DST transition', () => {
	const axis = createChartTickFormatter('Europe/Zurich');
	const crosshair = createChartTimeFormatter('Europe/Zurich');
	for (const [utc, local] of [['00:30', '01:30'], ['01:30', '03:30']]) {
		const stamp = time(Date.parse(`2026-03-29T${utc}:00Z`) / 1000);
		expect(axis(stamp, TickMarkType.Time, 'en-GB')).toBe(local);
		expect(crosshair(stamp).endsWith(local)).toBe(true);
	}
});

test('the overview quote rule prefers Chaos, then Divine, then the more valuable item', () => {
	expect(displayedMarketBase(CHAOS_ORB, DIVINE_ORB, 0.01)).toBe(DIVINE_ORB);
	expect(displayedMarketBase(DIVINE_ORB, 'item', 0.01)).toBe('item');
	expect(displayedMarketBase('base', 'quote', marketQuoteRate(1, 3, 2, 4))).toBe('quote');
	expect(displayedMarketBase('base', 'quote', marketQuoteRate(4, 1, 2, 1))).toBe('base');
	expect(displayedMarketBase('base', 'quote', marketQuoteRate(0, 1, null, null))).toBe('base');
});

test('the selected pair direction controls both price and the base volume', () => {
	function entry(timestamp: number, amount: number): MarketSeriesEntry {
		const ratio = { base: amount, quote: 1 };
		return { timestamp, highest_ratio: ratio, lowest_ratio: ratio, volume_traded: { base: 500, quote: 2 },
			highest_stock: {}, lowest_stock: {} };
	}
	const first = entry(3600, 250);
	const input = { entries: [first], baseCurrency: 'base', quoteCurrency: 'quote', barSizeHours: 1 };
	const original = buildChartSeries({ ...input, reversed: false });
	const appended = buildChartSeries({ ...input, entries: [first, entry(7200, 125)], reversed: false });
	const reversed = buildChartSeries({ ...input, reversed: true });
	expect(appended.candles[0]).toEqual(original.candles[0]);
	expect(original.candles[0].close).toBe(0.004);
	expect(original.volumes[0].value).toBe(500);
	expect(reversed.candles[0].close).toBe(250);
	expect(reversed.volumes[0].value).toBe(2);
});

test('midpoint and range use a time-only point at the start of a missing interval', () => {
	const candle = (hour: number): CandlePoint => ({ time: time(hour * 3600), open: 1, high: 3, low: 1, close: 1 });
	expect(buildRangeLineData([candle(0), candle(4), candle(16)], 4 * 3600)).toEqual([
		{ time: time(0), high: 3, low: 1, close: 2 },
		{ time: time(4 * 3600), high: 3, low: 1, close: 2 },
		{ time: time(8 * 3600) },
		{ time: time(16 * 3600), high: 3, low: 1, close: 2 }
	]);
});

test('series updates replace the latest bar and append, while backfills use setData', () => {
	const replacements: VolumePoint[][] = [];
	const updates: VolumePoint[] = [];
	const setPoints = createSeriesDataUpdater<VolumePoint>({
		setData: (points) => replacements.push(points),
		update: (point) => updates.push(point)
	});
	const first = { time: time(3600), value: 1 };
	const second = { time: time(7200), value: 2 };
	const revised = { ...second, value: 3 };
	const third = { time: time(10800), value: 4 };
	const prepend = { time: time(0), value: 5 };
	setPoints([first, second]);
	setPoints([{ ...first }, revised, third]);
	setPoints([first, revised, third]);
	setPoints([prepend, first, revised, third]);
	expect(updates).toEqual([revised, third]);
	expect(replacements).toEqual([[first, second], [prepend, first, revised, third]]);
});

test('new timestamps from a comparison preserve the visible timestamp and its fractional offset', () => {
	let grid: Time[] = [time(0), time(2), time(4), time(6), time(8)];
	let range = { from: 0.25, to: 3.75 } as LogicalRange;
	const restore = preserveTimeViewport({
		getVisibleLogicalRange: () => range,
		getVisibleRange: () => ({ from: time(0), to: time(8) }),
		coordinateToTime: () => time(4),
		width: () => 600,
		timeToIndex: (point) => {
			const index = grid.indexOf(point);
			return index < 0 ? null : index as TimePointIndex;
		},
		setVisibleLogicalRange: (next) => { range = next as LogicalRange; }
	});
	grid = [time(0), time(1), time(2), time(3), time(4), time(6), time(8)];
	restore();
	expect({ from: Number(range.from), to: Number(range.to) }).toEqual({ from: 2.25, to: 5.75 });
});
