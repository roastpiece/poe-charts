import type { UTCTimestamp } from 'lightweight-charts';
import type {
	MarketIndicatorConfig,
	MarketIndicatorCurrency,
	StockBar,
	StockInterval
} from './types';

export type MarketIndicatorPoint = {
	time: UTCTimestamp;
	value?: number;
};

export type StockRangePoint = {
	time: UTCTimestamp;
	low?: number;
	high?: number;
	close?: number;
};

export type MarketIndicatorResult = {
	primary: MarketIndicatorPoint[];
	secondary: MarketIndicatorPoint[];
	baseRange: StockRangePoint[];
	quoteRange: StockRangePoint[];
};

const median = (values: number[]): number => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
};

const rollingTransform = (
	values: Array<number | null>,
	window: number,
	transform: (segment: number[], current: number) => number | null
): Array<number | null> =>
	values.map((value, index) => {
		if (value == null || index < window - 1) return null;
		const segment = values.slice(index - window + 1, index + 1);
		if (segment.some((entry) => entry == null)) return null;
		return transform(segment as number[], value);
	});

export const rollingMedian = (values: Array<number | null>, length: number): Array<number | null> =>
	rollingTransform(values, Math.max(1, Math.floor(length)), (segment) => median(segment));

export const rollingRobustZScore = (values: Array<number | null>, length: number): Array<number | null> =>
	rollingTransform(values, Math.max(2, Math.floor(length)), (segment, current) => {
		const center = median(segment);
		const mad = median(segment.map((value) => Math.abs(value - center)));
		if (mad === 0) return current === center ? 0 : null;
		return (current - center) / (1.4826 * mad);
	});

const intervalFor = (bar: StockBar, currency: Exclude<MarketIndicatorCurrency, 'both'>): StockInterval | null =>
	currency === 'base' ? bar.base : bar.quote;

const combineLegs = (
	bar: StockBar,
	currency: MarketIndicatorCurrency,
	calculate: (interval: StockInterval, volume: number | null) => number | null,
	combine: (base: number, quote: number) => number = (base, quote) => (base + quote) / 2
): number | null => {
	if (currency !== 'both') {
		const interval = intervalFor(bar, currency);
		if (!interval) return null;
		return calculate(interval, currency === 'base' ? bar.baseVolume : bar.quoteVolume);
	}
	if (!bar.base || !bar.quote) return null;
	const base = calculate(bar.base, bar.baseVolume);
	const quote = calculate(bar.quote, bar.quoteVolume);
	return base == null || quote == null ? null : combine(base, quote);
};

const activity = (interval: StockInterval): number => {
	const denominator = Math.max(interval.midpoint, Number.EPSILON);
	return Math.min(2, Math.max(0, (interval.high - interval.low) / denominator));
};

const volumeFor = (bar: StockBar, currency: MarketIndicatorCurrency): number | null => {
	if (currency === 'base') return bar.baseVolume;
	if (currency === 'quote') return bar.quoteVolume;
	if (bar.baseVolume == null || bar.quoteVolume == null) return null;
	return Math.sqrt(Math.max(0, bar.baseVolume) * Math.max(0, bar.quoteVolume));
};

const rawValues = (bars: StockBar[], config: MarketIndicatorConfig): Array<number | null> =>
	bars.map((bar) => {
		switch (config.type) {
			case 'stock-activity':
				return combineLegs(bar, config.currency, (interval) => activity(interval));
			case 'depth-index':
				if (!bar.base || !bar.quote) return null;
				return 0.5 * (Math.log1p(bar.base.midpoint) + Math.log1p(bar.quote.midpoint));
			case 'turnover':
				return combineLegs(
					bar,
					config.currency,
					(interval, volume) => {
						if (volume == null || interval.midpoint <= 0) return null;
						return Math.max(0, volume) / interval.midpoint;
					},
					(base, quote) => Math.sqrt(base * quote)
				);
			case 'stock-imbalance':
				if (!bar.base || !bar.quote || bar.price == null || bar.price <= 0) return null;
				if (bar.base.midpoint <= 0 || bar.quote.midpoint <= 0) return null;
				return Math.log((bar.base.midpoint * bar.price) / bar.quote.midpoint);
			default:
				return null;
		}
	});

const toPoints = (bars: StockBar[], values: Array<number | null>): MarketIndicatorPoint[] =>
	bars.map((bar, index) => {
		const value = values[index];
		return value == null || !Number.isFinite(value) ? { time: bar.time } : { time: bar.time, value };
	});

const rangePoints = (
	bars: StockBar[],
	currency: Exclude<MarketIndicatorCurrency, 'both'>
): StockRangePoint[] =>
	bars.map((bar) => {
		const interval = intervalFor(bar, currency);
		if (!interval) return { time: bar.time };
		return {
			time: bar.time,
			low: Math.log1p(interval.low),
			high: Math.log1p(interval.high),
			close: Math.log1p(interval.midpoint)
		};
	});

export const calculateMarketIndicator = (
	bars: StockBar[],
	config: MarketIndicatorConfig
): MarketIndicatorResult => {
	if (config.type === 'stock-range') {
		return {
			primary: [],
			secondary: [],
			baseRange: config.currency === 'quote' ? [] : rangePoints(bars, 'base'),
			quoteRange: config.currency === 'base' ? [] : rangePoints(bars, 'quote')
		};
	}

	let values = rawValues(bars, config);
	if (config.smoothing === 'rolling-median') values = rollingMedian(values, config.length);
	if (config.normalization === 'rolling-z-score') values = rollingRobustZScore(values, config.length);

	let secondary: MarketIndicatorPoint[] = [];
	if (config.type === 'stock-activity' && config.compareVolume) {
		const volumes = bars.map((bar) => {
			const volume = volumeFor(bar, config.currency);
			return volume == null || volume < 0 ? null : Math.log1p(volume);
		});
		secondary = toPoints(bars, rollingRobustZScore(volumes, config.length));
	}

	return {
		primary: toPoints(bars, values),
		secondary,
		baseRange: [],
		quoteRange: []
	};
};
