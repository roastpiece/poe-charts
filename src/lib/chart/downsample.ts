import type { UTCTimestamp } from 'lightweight-charts';
import type { CandlePoint, StockBar, StockInterval, VolumePoint } from './types';

const bucketStart = (timestamp: number, sizeSeconds: number): number =>
	Math.floor(timestamp / sizeSeconds) * sizeSeconds;

export const downsampleSeries = (
	candles: CandlePoint[],
	volumes: VolumePoint[],
	sizeSeconds: number,
	stocks: StockBar[] = []
): { candles: CandlePoint[]; volumes: VolumePoint[]; stocks: StockBar[] } => {
	const candleBuckets: CandlePoint[] = [];
	for (const candle of candles) {
		const start = bucketStart(Number(candle.time), sizeSeconds) as UTCTimestamp;
		const bucket = candleBuckets.at(-1);
		if (!bucket || bucket.time !== start) {
			candleBuckets.push({
				time: start,
				open: candle.open,
				high: candle.high,
				low: candle.low,
				close: candle.close
			});
			continue;
		}
		bucket.high = Math.max(bucket.high, candle.high);
		bucket.low = Math.min(bucket.low, candle.low);
		bucket.close = candle.close;
	}

	const volumeBuckets: VolumePoint[] = [];
	for (const point of volumes) {
		const start = bucketStart(Number(point.time), sizeSeconds) as UTCTimestamp;
		const bucket = volumeBuckets.at(-1);
		if (!bucket || bucket.time !== start) {
			volumeBuckets.push({
				time: start,
				value: point.value,
				color: point.color
			});
			continue;
		}
		bucket.value += point.value;
	}

	const median = (values: number[]): number => {
		const sorted = [...values].sort((a, b) => a - b);
		const middle = Math.floor(sorted.length / 2);
		return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
	};
	const aggregateInterval = (values: StockInterval[]): StockInterval | null => {
		if (values.length === 0) return null;
		return {
			low: Math.min(...values.map((entry) => entry.low)),
			high: Math.max(...values.map((entry) => entry.high)),
			midpoint: median(values.map((entry) => entry.midpoint))
		};
	};

	const stockGroups = new Map<number, StockBar[]>();
	for (const point of stocks) {
		const start = bucketStart(Number(point.time), sizeSeconds);
		const group = stockGroups.get(start);
		if (group) group.push(point);
		else stockGroups.set(start, [point]);
	}
	const stockBuckets: StockBar[] = Array.from(stockGroups, ([start, points]) => {
		const sum = (values: Array<number | null>): number | null => {
			const usable = values.filter((value): value is number => value != null && Number.isFinite(value));
			return usable.length === 0 ? null : usable.reduce((total, value) => total + value, 0);
		};
		const prices = points
			.map((point) => point.price)
			.filter((value): value is number => value != null && Number.isFinite(value));
		return {
			time: start as UTCTimestamp,
			base: aggregateInterval(
				points.map((point) => point.base).filter((value): value is StockInterval => value !== null)
			),
			quote: aggregateInterval(
				points.map((point) => point.quote).filter((value): value is StockInterval => value !== null)
			),
			baseVolume: sum(points.map((point) => point.baseVolume)),
			quoteVolume: sum(points.map((point) => point.quoteVolume)),
			price: prices.length === 0 ? null : prices.at(-1)!
		};
	});

	return { candles: candleBuckets, volumes: volumeBuckets, stocks: stockBuckets };
};
