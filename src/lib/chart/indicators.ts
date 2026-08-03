import type {
	CandlePoint,
	IndicatorConfig,
	IndicatorSource,
	IndicatorType,
	SourceBar,
	VolumePoint
} from './types';

export const indicatorNeedsLength = (type: IndicatorType): boolean => {
	return (
		type === 'simple-moving-average' ||
		type === 'momentum' ||
		type === 'percent-change' ||
		type === 'correlation' ||
		type === 'bollinger-bands'
	);
};

export const indicatorNeedsComparison = (type: IndicatorType): boolean => {
	return type === 'correlation' || type === 'product' || type === 'ratio' || type === 'spread' || type === 'sum';
};

const sourceValue = (bar: SourceBar, source: IndicatorSource): number => {
	return bar[source];
};

export const buildSourceBars = (candles: CandlePoint[], volumes: VolumePoint[]): SourceBar[] => {
	const volumeByTime = new Map<number, number>();
	for (const point of volumes) volumeByTime.set(Number(point.time), point.value);

	return candles.map((candle) => ({
		time: candle.time,
		open: candle.open,
		high: candle.high,
		low: candle.low,
		close: candle.close,
		volume: volumeByTime.get(Number(candle.time)) ?? 0
	}));
};

const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

const rollingCorrelation = (left: number[], right: number[]): number | null => {
	if (left.length !== right.length || left.length === 0) return null;
	const meanLeft = mean(left);
	const meanRight = mean(right);
	let numerator = 0;
	let leftVariance = 0;
	let rightVariance = 0;

	for (let index = 0; index < left.length; index += 1) {
		const leftDelta = left[index] - meanLeft;
		const rightDelta = right[index] - meanRight;
		numerator += leftDelta * rightDelta;
		leftVariance += leftDelta * leftDelta;
		rightVariance += rightDelta * rightDelta;
	}

	const denominator = Math.sqrt(leftVariance * rightVariance);
	if (!Number.isFinite(denominator) || denominator === 0) return null;
	return numerator / denominator;
};

export const calculateIndicatorPoints = (bars: SourceBar[], config: IndicatorConfig): VolumePoint[] => {
	const line: Array<VolumePoint | null> = [];
	const window = Math.max(1, Math.floor(config.length));

	for (let index = 0; index < bars.length; index += 1) {
		const current = bars[index];
		const primary = sourceValue(current, config.source);
		const secondary = sourceValue(current, config.compareSource);
		let value: number | null = null;

		switch (config.type) {
			case 'average-price':
				value = (current.open + current.high + current.low + current.close) / 4;
				break;
			case 'median-price':
				value = (current.high + current.low) / 2;
				break;
			case 'weighted-close':
				value = (current.high + current.low + current.close * 2) / 4;
				break;
			case 'simple-moving-average': {
				if (index < window - 1) break;
				const segment = bars.slice(index - window + 1, index + 1).map((entry) => sourceValue(entry, config.source));
				value = mean(segment);
				break;
			}
			case 'momentum': {
				if (index < window) break;
				const previous = sourceValue(bars[index - window], config.source);
				value = primary - previous;
				break;
			}
			case 'percent-change': {
				if (index < window) break;
				const previous = sourceValue(bars[index - window], config.source);
				if (previous === 0) break;
				value = ((primary - previous) / previous) * 100;
				break;
			}
			case 'product':
				value = primary * secondary;
				break;
			case 'ratio':
				if (secondary === 0) break;
				value = primary / secondary;
				break;
			case 'spread':
				value = primary - secondary;
				break;
			case 'sum':
				value = primary + secondary;
				break;
			case 'correlation': {
				if (index < window - 1) break;
				const leftWindow = bars.slice(index - window + 1, index + 1).map((entry) => sourceValue(entry, config.source));
				const rightWindow = bars
					.slice(index - window + 1, index + 1)
					.map((entry) => sourceValue(entry, config.compareSource));
				value = rollingCorrelation(leftWindow, rightWindow);
				break;
			}
			default:
				break;
		}

		if (value == null || !Number.isFinite(value)) {
			line.push(null);
			continue;
		}

		line.push({
			time: current.time,
			value,
			color: undefined
		});
	}

	return line.filter((point): point is VolumePoint => point !== null);
};

export const calculateBollingerBandsPoints = (
	bars: SourceBar[],
	config: IndicatorConfig
): { upper: VolumePoint[]; middle: VolumePoint[]; lower: VolumePoint[] } => {
	const upper: VolumePoint[] = [];
	const middle: VolumePoint[] = [];
	const lower: VolumePoint[] = [];
	const window = Math.max(1, Math.floor(config.length));

	for (let index = 0; index < bars.length; index += 1) {
		if (index < window - 1) continue;
		const segment = bars
			.slice(index - window + 1, index + 1)
			.map((entry) => sourceValue(entry, config.source));
		const avg = mean(segment);
		const variance = segment.reduce((sum, value) => sum + (value - avg) * (value - avg), 0) / segment.length;
		const deviation = Math.sqrt(variance);
		if (!Number.isFinite(avg) || !Number.isFinite(deviation)) continue;

		const time = bars[index].time;
		middle.push({ time, value: avg });
		upper.push({ time, value: avg + 2 * deviation });
		lower.push({ time, value: avg - 2 * deviation });
	}

	return { upper, middle, lower };
};
