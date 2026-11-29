import type { UTCTimestamp } from 'lightweight-charts';
import type { CandlePoint, VolumePoint } from './types';

const bucketStart = (timestamp: number, sizeSeconds: number): number =>
	Math.floor(timestamp / sizeSeconds) * sizeSeconds;

export const downsampleSeries = (
	candles: CandlePoint[],
	volumes: VolumePoint[],
	sizeSeconds: number
): { candles: CandlePoint[]; volumes: VolumePoint[] } => {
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

	return { candles: candleBuckets, volumes: volumeBuckets };
};
