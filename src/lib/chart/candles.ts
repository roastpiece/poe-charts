import type { UTCTimestamp } from 'lightweight-charts';
import { downsampleSeries } from './downsample';
import type { CandlePoint, MarketSeriesEntry, VolumePoint } from './types';

export const RATIO_OUTLIER_MULTIPLIER = 4;

const VOLUME_COLOR = 'rgba(14, 165, 233, 0.65)';

export const getValueByKey = (record: Record<string, number> | undefined, key: string): number | undefined => {
	if (!record) return undefined;
	const direct = record[key];
	if (typeof direct === 'number') return direct;

	const targetKey = key.toLowerCase();
	for (const [entryKey, value] of Object.entries(record)) {
		if (entryKey.toLowerCase() === targetKey) return value;
	}

	return undefined;
};

export const getRatioBounds = (
	entry: MarketSeriesEntry,
	baseCurrency: string,
	quoteCurrency: string,
	referenceRate?: number | null
): { low: number; high: number } | null => {
	const toRate = (record: Record<string, number> | undefined): number | null => {
		if (!record) return null;
		const baseAmount = getValueByKey(record, baseCurrency);
		const quoteAmount = getValueByKey(record, quoteCurrency);
		if (baseAmount == null || quoteAmount == null) return null;
		if (!Number.isFinite(baseAmount) || baseAmount === 0 || !Number.isFinite(quoteAmount)) return null;
		return quoteAmount / baseAmount;
	};

	const rates = [toRate(entry.lowest_ratio), toRate(entry.highest_ratio)].filter(
		(value): value is number => value != null && Number.isFinite(value)
	);

	const canUseReference = typeof referenceRate === 'number' && Number.isFinite(referenceRate) && referenceRate > 0;
	const filteredRates = canUseReference
		? rates.filter(
				(rate) =>
					rate >= (referenceRate as number) / RATIO_OUTLIER_MULTIPLIER &&
					rate <= (referenceRate as number) * RATIO_OUTLIER_MULTIPLIER
			)
		: rates;

	const usableRates =
		filteredRates.length > 0
			? filteredRates
			: canUseReference && rates.length > 0
				? [...rates]
						.sort((a, b) => Math.abs(a - (referenceRate as number)) - Math.abs(b - (referenceRate as number)))
						.slice(0, 1)
				: rates;

	if (usableRates.length === 0) return null;
	if (usableRates.length === 1) return { low: usableRates[0], high: usableRates[0] };
	const low = Math.min(...usableRates);
	const high = Math.max(...usableRates);
	return { low, high };
};

export const getRepresentativeRate = (
	entries: MarketSeriesEntry[],
	baseCurrency: string,
	quoteCurrency: string
): number | null => {
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const bounds = getRatioBounds(entries[index], baseCurrency, quoteCurrency);
		if (bounds == null) continue;
		const mid = (bounds.low + bounds.high) / 2;
		if (Number.isFinite(mid)) return mid;
	}

	return null;
};

export const buildRangeLineData = (
	candles: CandlePoint[]
): { midpointData: VolumePoint[]; highData: VolumePoint[]; lowData: VolumePoint[] } => {
	const midpointData: VolumePoint[] = [];
	const highData: VolumePoint[] = [];
	const lowData: VolumePoint[] = [];

	for (const candle of candles) {
		midpointData.push({
			time: candle.time,
			value: (candle.high + candle.low) / 2
		});
		highData.push({ time: candle.time, value: candle.high });
		lowData.push({ time: candle.time, value: candle.low });
	}

	return { midpointData, highData, lowData };
};

export type RawRangeCandle = {
	time: UTCTimestamp;
	open: number;
	high: number;
	low: number;
	close: number;
	color: string;
	borderColor: string;
	wickColor: string;
};

export const toRawRangeCandles = (candles: CandlePoint[]): RawRangeCandle[] => {
	let previousMidpoint: number | null = null;
	return candles.map((candle) => {
		const midpoint = (candle.high + candle.low) / 2;
		const isUp = previousMidpoint == null ? candle.close >= candle.open : midpoint >= previousMidpoint;
		previousMidpoint = midpoint;

		const bodyColor = isUp ? '#22c55e' : '#ef4444';
		return {
			time: candle.time,
			open: candle.low,
			high: candle.high,
			low: candle.low,
			close: candle.high,
			color: bodyColor,
			borderColor: bodyColor,
			wickColor: bodyColor
		};
	});
};

export const buildChartSeries = (input: {
	entries: MarketSeriesEntry[];
	baseCurrency: string;
	quoteCurrency: string;
	forcePairReverse: boolean;
	autoReverseIfQuoteLower: boolean;
	barSizeHours: number;
}): {
	autoPairReversed: boolean;
	shouldReverse: boolean;
	candles: CandlePoint[];
	volumes: VolumePoint[];
} => {
	const allEntries = [...input.entries].sort((a, b) => a.timestamp - b.timestamp);
	const representativeRate = getRepresentativeRate(allEntries, input.baseCurrency, input.quoteCurrency);
	const autoPairReversed = Boolean(
		input.autoReverseIfQuoteLower && representativeRate != null && representativeRate < 1
	);
	const shouldReverse = input.forcePairReverse || autoPairReversed;
	const chartBaseCurrency = shouldReverse ? input.quoteCurrency : input.baseCurrency;
	const chartQuoteCurrency = shouldReverse ? input.baseCurrency : input.quoteCurrency;

	let previousClose: number | null = representativeRate;
	const chartPoints: CandlePoint[] = allEntries
		.map((entry) => {
			const bounds = getRatioBounds(entry, chartBaseCurrency, chartQuoteCurrency, previousClose ?? representativeRate);
			if (bounds == null) return null;

			const mid = (bounds.low + bounds.high) / 2;
			const open = previousClose ?? mid;
			const close = mid;
			const high = Math.max(bounds.high, open, close);
			const low = Math.min(bounds.low, open, close);
			previousClose = close;

			return {
				time: entry.timestamp as UTCTimestamp,
				open,
				high,
				low,
				close
			};
		})
		.filter((point): point is CandlePoint => point !== null);

	const volumePoints: VolumePoint[] = allEntries
		.map<VolumePoint | null>((entry) => {
			const volume = getValueByKey(entry.volume_traded, chartBaseCurrency);
			if (volume == null) return null;

			return {
				time: entry.timestamp as UTCTimestamp,
				value: volume,
				color: VOLUME_COLOR
			};
		})
		.filter((point): point is VolumePoint => point !== null);

	const aggregated =
		input.barSizeHours > 1
			? downsampleSeries(chartPoints, volumePoints, input.barSizeHours * 3600)
			: { candles: chartPoints, volumes: volumePoints };

	return {
		autoPairReversed,
		shouldReverse,
		candles: aggregated.candles,
		volumes: aggregated.volumes
	};
};
