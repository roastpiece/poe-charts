import { HistogramSeries, LineSeries, LineStyle, type IChartApi } from 'lightweight-charts';
import { createHLCAreaSeries } from '@tradingview/lwc-plugin-hlc-area-series';
import { calculateBollingerBandsPoints, calculateIndicatorPoints } from '#lib/chart/indicators.ts';
import { calculateMarketIndicator } from '#lib/chart/marketIndicators.ts';
import type { IndicatorConfig, MarketIndicatorConfig, SourceBar, StockBar } from '#lib/chart/types.ts';
import { createSeriesDataUpdater } from '#lib/chart/plot/seriesData.ts';

export type IndicatorSeries = { update: () => void; remove: () => void };

export function createTechnicalSeries(
	chart: IChartApi, config: IndicatorConfig, paneIndex: number, bars: () => SourceBar[]
): IndicatorSeries {
	const options = { visible: !config.hidden, title: '', priceLineVisible: false };
	if (config.type === 'bollinger-bands') {
		const middle = chart.addSeries(LineSeries, {
			...options, color: config.color, lineWidth: 1, lineStyle: LineStyle.LargeDashed,
			lastValueVisible: false, crosshairMarkerVisible: false
		}, paneIndex);
		const band = (color: string | undefined) => chart.addSeries(LineSeries, {
			...options, color, lineWidth: 1, lineStyle: LineStyle.Dashed,
			lastValueVisible: false, crosshairMarkerVisible: false
		}, paneIndex);
		const upper = band(config.upperColor);
		const lower = band(config.lowerColor);
		const setMiddle = createSeriesDataUpdater(middle);
		const setUpper = createSeriesDataUpdater(upper);
		const setLower = createSeriesDataUpdater(lower);
		return {
			update: () => {
				const points = calculateBollingerBandsPoints(bars(), config);
				setMiddle(points.middle);
				setUpper(points.upper);
				setLower(points.lower);
			},
			remove: () => { for (const series of [middle, upper, lower]) chart.removeSeries(series); }
		};
	}
	const series = chart.addSeries(LineSeries, {
		...options, color: config.color, lineWidth: 2, lastValueVisible: true
	}, paneIndex);
	const setPoints = createSeriesDataUpdater(series);
	return {
		update: () => setPoints(calculateIndicatorPoints(bars(), config)),
		remove: () => chart.removeSeries(series)
	};
}

export function createMarketSeries(
	chart: IChartApi, config: MarketIndicatorConfig, paneIndex: number, stocks: () => StockBar[]
): IndicatorSeries {
	const options = { visible: !config.hidden, title: '' };
	if (config.type === 'stock-range') {
		const range = (color: string, defaults: { high: string; low: string; close: string; upperFill: string; lowerFill: string }) => {
			const custom = color !== defaults.close;
			return createHLCAreaSeries(chart, {
				...options,
				priceFormat: { type: 'custom', formatter: (value: number) => Math.round(Math.expm1(value)).toLocaleString() },
				highLineColor: custom ? color : defaults.high,
				lowLineColor: custom ? color : defaults.low,
				closeLineColor: color,
				highAreaColor: custom ? `${color}2e` : defaults.upperFill,
				lowAreaColor: custom ? `${color}1a` : defaults.lowerFill,
				lineType: 'step'
			}, paneIndex);
		};
		const base = config.currency !== 'quote' ? range(config.baseColor ?? '#e0f2fe', {
			high: '#f3c891', low: '#5ac2f5', close: '#e0f2fe', upperFill: 'rgba(56, 189, 248, 0.18)', lowerFill: 'rgba(14, 165, 233, 0.10)'
		}) : null;
		const quote = config.currency !== 'base' ? range(config.quoteColor ?? '#ede9fe', {
			high: '#a78bfa', low: '#b999ff', close: '#ede9fe', upperFill: 'rgba(167, 139, 250, 0.16)', lowerFill: 'rgba(124, 58, 237, 0.10)'
		}) : null;
		const setBase = base && createSeriesDataUpdater(base);
		const setQuote = quote && createSeriesDataUpdater(quote);
		return {
			update: () => {
				const result = calculateMarketIndicator(stocks(), config);
				setBase?.(result.baseRange);
				setQuote?.(result.quoteRange);
			},
			remove: () => {
				if (base) chart.removeSeries(base);
				if (quote) chart.removeSeries(quote);
			}
		};
	}

	const definition = config.type === 'stock-activity' || config.type === 'turnover' ? HistogramSeries : LineSeries;
	const primary = chart.addSeries(definition, {
		...options, color: config.color, priceLineVisible: false, lastValueVisible: true,
		priceFormat: { type: 'custom', formatter: (value: number) => value.toFixed(3) }
	}, paneIndex);
	const secondary = config.type === 'stock-activity' && config.compareVolume
		? chart.addSeries(LineSeries, {
			...options, color: config.secondaryColor, lineWidth: 1, priceLineVisible: false, lastValueVisible: false
		}, paneIndex)
		: null;
	const setPrimary = createSeriesDataUpdater(primary);
	const setSecondary = secondary && createSeriesDataUpdater(secondary);
	return {
		update: () => {
			const result = calculateMarketIndicator(stocks(), config);
			setPrimary(result.primary);
			setSecondary?.(result.secondary);
		},
		remove: () => {
			chart.removeSeries(primary);
			if (secondary) chart.removeSeries(secondary);
		}
	};
}
