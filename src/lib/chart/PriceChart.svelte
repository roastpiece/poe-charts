<script lang="ts">
	import { onMount } from 'svelte';
	import {
		CandlestickSeries,
		ColorType,
		CrosshairMode,
		createChart,
		HistogramSeries,
		LineSeries,
		LineStyle,
		type IChartApi,
		type ISeriesApi
	} from 'lightweight-charts';
	import { createHLCAreaSeries } from '@tradingview/lwc-plugin-hlc-area-series';
	import { DrawingManager, type OHLC } from 'lightweight-charts-drawing';
	import DrawingToolbar from './drawing/DrawingToolbar.svelte';
	import { INDICATOR_COLORS, INDICATOR_TYPES } from './constants';
	import { buildRangeLineData, toRawRangeCandles } from './candles';
	import {
		buildSourceBars,
		calculateBollingerBandsPoints,
		calculateIndicatorPoints
	} from './indicators';
	import { calculateMarketIndicator } from './marketIndicators';
	import { createChartTimeFormatter, toUtcMillis } from './utils';
	import type {
		CandlePoint,
		ChartMode,
		IndicatorConfig,
		IndicatorType,
		MarketIndicatorConfig,
		StockBar,
		VolumePoint
	} from './types';

	const INITIAL_RIGHT_OFFSET_BARS = 12;

	let {
		loading,
		error,
		onvisiblechange,
		ondrawingchange
	}: {
		loading: boolean;
		error: string;
		onvisiblechange?: (range: { start: number; end: number; panningRight: boolean; atRightEdge: boolean }) => void;
		ondrawingchange?: (raw: string) => void;
	} = $props();

	let priceChartContainer: HTMLDivElement | undefined = $state();
	let priceChart: IChartApi | null = null;
	let priceSeries: ISeriesApi<'Candlestick'> | null = null;
	let midpointSeries: ISeriesApi<'Line'> | null = null;
	let highSeries: ISeriesApi<'Line'> | null = null;
	let lowSeries: ISeriesApi<'Line'> | null = null;
	let volumeSeries: ISeriesApi<'Histogram'> | null = null;
	let drawingManager: DrawingManager | null = null;
	let drawingToolbar: DrawingToolbar | undefined = $state();
	let attachedDrawingSeries: ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | null = null;
	let drawingPersistTimer = 0;
	const indicatorSeries = new Map<number, ISeriesApi<'Line'>[]>();
	let marketIndicatorCleanups: Array<() => void> = [];

	let latestCandles: CandlePoint[] = [];
	let latestVolumes: VolumePoint[] = [];
	let latestStocks: StockBar[] = [];
	let activeChartMode: ChartMode = 'raw-range-candles';
	let activeBarSizeHours = 1;
	let activeTimeZone = 'UTC';
	let activeIndicatorConfigs: IndicatorConfig[] = [];
	let activeMarketIndicatorConfigs: MarketIndicatorConfig[] = [];
	let suppressVisibleRangeLoad = false;

	const indicatorLabelByType = new Map(INDICATOR_TYPES.map((entry) => [entry.value, entry.label]));

	const indicatorDisplayName = (type: IndicatorType): string => indicatorLabelByType.get(type) ?? type;

	const toTimestampSeconds = (value: unknown): number | null => {
		if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value);
		if (typeof value === 'string') {
			const parsed = Date.parse(value);
			return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
		}
		const millis = toUtcMillis(value);
		if (millis == null) return null;
		return Math.floor(millis / 1000);
	};

	const schedulePersistDrawings = () => {
		if (typeof window === 'undefined') return;
		window.clearTimeout(drawingPersistTimer);
		drawingPersistTimer = window.setTimeout(() => {
			const raw = drawingManager?.exportJSON();
			if (raw != null) ondrawingchange?.(raw);
		}, 200);
	};

	const drawingBars = (): OHLC[] => {
		const volumeByTime = new Map(latestVolumes.map((point) => [point.time, point.value]));
		return latestCandles.map((candle) => ({
			time: candle.time,
			open: candle.open,
			high: candle.high,
			low: candle.low,
			close: candle.close,
			volume: volumeByTime.get(candle.time)
		}));
	};

	const showsFullOhlc = () => activeBarSizeHours > 1;

	const getActiveDrawingSeries = () => {
		if (!priceSeries || !midpointSeries) return null;
		if (showsFullOhlc() || activeChartMode !== 'midpoint-range') return priceSeries;
		return midpointSeries;
	};

	const syncDrawingManagerAttachment = () => {
		if (!priceChart) return;
		const targetSeries = getActiveDrawingSeries();
		if (!targetSeries) return;
		if (drawingManager && attachedDrawingSeries === targetSeries) return;

		const savedJson = drawingManager?.exportJSON() ?? null;
		const savedTool = drawingManager?.tool() ?? null;
		drawingToolbar?.setManager(null);
		drawingManager?.destroy();
		drawingManager = new DrawingManager(priceChart, targetSeries, {
			bars: drawingBars,
			magnet: 'off',
			keyboard: true,
			touchHitTolerance: 16,
			timeInfo: () => ({
				timeZone: activeTimeZone,
				intraday: true
			})
		});
		attachedDrawingSeries = targetSeries;
		if (savedJson) drawingManager.importJSON(savedJson);
		if (savedTool) drawingManager.setTool(savedTool);
		drawingManager.on('change', schedulePersistDrawings);
		drawingToolbar?.setManager(drawingManager);
	};

	const getChartHeight = (): number =>
		Math.max(420, priceChartContainer?.clientHeight || Math.floor(window.innerHeight - 250));

	const clearIndicatorSeries = () => {
		if (!priceChart) return;
		for (const seriesGroup of indicatorSeries.values()) {
			for (const series of seriesGroup) {
				priceChart.removeSeries(series);
			}
		}
		indicatorSeries.clear();
	};

	const clearMarketIndicatorSeries = () => {
		for (const cleanup of marketIndicatorCleanups) cleanup();
		marketIndicatorCleanups = [];
	};

	const reflowPaneSizes = () => {
		if (!priceChart) return;
		const panes = priceChart.panes();
		if (panes.length === 0) return;

		panes[0]?.setStretchFactor(6);
		panes[1]?.setStretchFactor(2);
		for (let paneIndex = 2; paneIndex < panes.length; paneIndex += 1) {
			panes[paneIndex].setStretchFactor(2);
			priceChart.priceScale('right', paneIndex).applyOptions({
				borderColor: '#334155',
				scaleMargins: { top: 0.08, bottom: 0.08 }
			});
		}
	};

	const renderIndicators = (candles: CandlePoint[], volumes: VolumePoint[]) => {
		if (!priceChart || !priceSeries || !volumeSeries) return;
		const chart = priceChart;

		clearMarketIndicatorSeries();
		clearIndicatorSeries();
		if (activeIndicatorConfigs.length === 0) {
			reflowPaneSizes();
			return;
		}

		const bars = buildSourceBars(candles, volumes);
		let nextPaneIndex = 2;

		activeIndicatorConfigs.forEach((config, configIndex) => {
			const paneIndex = config.placement === 'pane' ? nextPaneIndex++ : 0;
			const color = INDICATOR_COLORS[configIndex % INDICATOR_COLORS.length];

			if (config.type === 'bollinger-bands') {
				const bands = calculateBollingerBandsPoints(bars, config);
				if (bands.middle.length === 0) return;

				const middleSeries = chart.addSeries(
					LineSeries,
					{
						color: 'rgba(226, 232, 240, 0.85)',
						lineWidth: 1,
						lineStyle: LineStyle.LargeDashed,
						priceLineVisible: false,
						lastValueVisible: false,
						crosshairMarkerVisible: false
					},
					paneIndex
				);
				const upperSeries = chart.addSeries(
					LineSeries,
					{
						color: 'rgba(226, 232, 240, 0.85)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						priceLineVisible: false,
						lastValueVisible: false,
						crosshairMarkerVisible: false
					},
					paneIndex
				);
				const lowerSeries = chart.addSeries(
					LineSeries,
					{
						color: 'rgba(148, 163, 184, 0.85)',
						lineWidth: 1,
						lineStyle: LineStyle.Dashed,
						priceLineVisible: false,
						lastValueVisible: false,
						crosshairMarkerVisible: false
					},
					paneIndex
				);

				middleSeries.setData(bands.middle);
				upperSeries.setData(bands.upper);
				lowerSeries.setData(bands.lower);
				indicatorSeries.set(config.id, [middleSeries, upperSeries, lowerSeries]);
				return;
			}

			const points = calculateIndicatorPoints(bars, config);
			if (points.length === 0) return;
			const series = chart.addSeries(
				LineSeries,
				{
					color,
					lineWidth: 2,
					priceLineVisible: false,
					lastValueVisible: true,
					title: indicatorDisplayName(config.type)
				},
				paneIndex
			);

			series.setData(points);
			indicatorSeries.set(config.id, [series]);
		});

		reflowPaneSizes();
	};

	const renderMarketIndicators = (stocks: StockBar[]) => {
		if (!priceChart) return;
		const chart = priceChart;
		clearMarketIndicatorSeries();

		for (const config of activeMarketIndicatorConfigs) {
			const paneIndex = chart.panes().length;
			const result = calculateMarketIndicator(stocks, config);
			const registered: Array<() => void> = [];
			const register = <T,>(series: T, remove: (value: T) => void): T => {
				registered.push(() => remove(series));
				return series;
			};

			if (config.type === 'stock-range') {
				const formatRawStock = (value: number) => Math.round(Math.expm1(value)).toLocaleString();
				if (result.baseRange.length > 0) {
					const series = register(
						createHLCAreaSeries(chart, {
							title: config.currency === 'both' ? 'Base stock' : 'Stock range',
							priceFormat: { type: 'custom', formatter: formatRawStock },
							highLineColor: '#38bdf8',
							lowLineColor: '#0284c7',
							closeLineColor: '#e0f2fe',
							highAreaColor: 'rgba(56, 189, 248, 0.18)',
							lowAreaColor: 'rgba(14, 165, 233, 0.10)',
							lineType: 'step'
						}, paneIndex),
						(series) => chart.removeSeries(series)
					);
					series.setData(result.baseRange);
				}
				if (result.quoteRange.length > 0) {
					const series = register(
						createHLCAreaSeries(chart, {
							title: config.currency === 'both' ? 'Quote stock' : 'Stock range',
							priceFormat: { type: 'custom', formatter: formatRawStock },
							highLineColor: '#a78bfa',
							lowLineColor: '#7c3aed',
							closeLineColor: '#ede9fe',
							highAreaColor: 'rgba(167, 139, 250, 0.16)',
							lowAreaColor: 'rgba(124, 58, 237, 0.10)',
							lineType: 'step'
						}, paneIndex),
						(series) => chart.removeSeries(series)
					);
					series.setData(result.quoteRange);
				}
			} else {
				const histogram = config.type === 'stock-activity' || config.type === 'turnover';
				const definition = histogram ? HistogramSeries : LineSeries;
				const title =
					config.type === 'stock-activity'
						? 'Stock activity'
						: config.type === 'depth-index'
							? 'Depth index'
							: config.type === 'turnover'
								? 'Turnover'
								: 'Stock imbalance (experimental)';
				const primary = register(
					chart.addSeries(
						definition,
						{
							title,
							color: config.type === 'stock-imbalance' ? '#f472b6' : '#22d3ee',
							priceLineVisible: false,
							lastValueVisible: true,
							priceFormat: { type: 'custom', formatter: (value: number) => value.toFixed(3) }
						},
						paneIndex
					),
					(series) => chart.removeSeries(series)
				);
				primary.setData(result.primary);

				if (result.secondary.length > 0) {
					const comparison = register(
						chart.addSeries(
							LineSeries,
							{
								title: 'Normalized volume',
								color: '#f59e0b',
								lineWidth: 1,
								priceLineVisible: false,
								lastValueVisible: false
							},
							paneIndex
						),
						(series) => chart.removeSeries(series)
					);
					comparison.setData(result.secondary);
				}
			}

			if (registered.length > 0) {
				marketIndicatorCleanups.push(() => {
					for (const cleanup of registered) cleanup();
				});
			}
		}
		reflowPaneSizes();
	};

	const rescaleAxes = () => {
		if (!priceChart) return;
		for (let paneIndex = 0; paneIndex < priceChart.panes().length; paneIndex += 1) {
			priceChart.priceScale('right', paneIndex).applyOptions({ autoScale: true });
		}
		priceChart.timeScale().fitContent();
	};

	type PriceLines = {
		priceSeries: ISeriesApi<'Candlestick'>;
		midpointSeries: ISeriesApi<'Line'>;
		highSeries: ISeriesApi<'Line'>;
		lowSeries: ISeriesApi<'Line'>;
	};

	const drawPrices = ({ priceSeries, midpointSeries, highSeries, lowSeries }: PriceLines,
		candles: CandlePoint[], up?: string, down?: string) => {
		if (showsFullOhlc() || activeChartMode === 'synthetic-candles') {
			priceSeries.applyOptions({ visible: true });
			midpointSeries.applyOptions({ visible: false });
			highSeries.applyOptions({ visible: false });
			lowSeries.applyOptions({ visible: false });
			priceSeries.setData(candles);
			midpointSeries.setData([]);
			highSeries.setData([]);
			lowSeries.setData([]);
		} else if (activeChartMode === 'raw-range-candles') {
			priceSeries.applyOptions({ visible: true });
			midpointSeries.applyOptions({ visible: false });
			highSeries.applyOptions({ visible: false });
			lowSeries.applyOptions({ visible: false });
			priceSeries.setData(toRawRangeCandles(candles, up, down));
			midpointSeries.setData([]);
			highSeries.setData([]);
			lowSeries.setData([]);
		} else {
			priceSeries.applyOptions({ visible: false });
			midpointSeries.applyOptions({ visible: true });
			highSeries.applyOptions({ visible: true });
			lowSeries.applyOptions({ visible: true });
			priceSeries.setData([]);
			const { midpointData, highData, lowData } = buildRangeLineData(candles);
			midpointSeries.setData(midpointData);
			highSeries.setData(highData);
			lowSeries.setData(lowData);
		}
	};

	const comparisons = new Map<string, PriceLines & { volume: ISeriesApi<'Histogram'> }>();

	export function removeComparison(name: string, fit: boolean) {
		const group = comparisons.get(name);
		if (!group) return;
		for (const series of Object.values(group)) priceChart?.removeSeries(series);
		comparisons.delete(name);
		if (fit) rescaleAxes();
	}

	export function drawComparison(name: string, hue: number, candles: CandlePoint[], volumes: VolumePoint[], fit: boolean) {
		if (!priceChart) return;
		const up = `hsl(${hue}, 85%, 72%)`;
		const down = `hsl(${hue}, 70%, 45%)`;
		let group = comparisons.get(name);
		if (!group && !candles.length && !volumes.length) return;
		if (!group) {
			const line = (middle: boolean) => priceChart!.addSeries(LineSeries, {
				color: middle ? up : down, lineWidth: middle ? 2 : 1, title: middle ? name : '',
				priceLineVisible: false, lastValueVisible: middle
			});
			group = {
				priceSeries: priceChart.addSeries(CandlestickSeries, { title: name, upColor: up, downColor: down,
					wickUpColor: up, wickDownColor: down, borderVisible: false, priceLineVisible: false }),
				midpointSeries: line(true), highSeries: line(false), lowSeries: line(false),
				volume: priceChart.addSeries(HistogramSeries, { title: name, priceFormat: { type: 'volume' },
					priceLineVisible: false, color: `hsla(${hue}, 80%, 65%, 0.48)` }, 1)
			};
			comparisons.set(name, group);
			priceChart.priceScale('right').applyOptions({ autoScale: true });
			priceChart.priceScale('right', 1).applyOptions({ autoScale: true });
		}
		const timeScale = priceChart.timeScale();
		const { shiftVisibleRangeOnNewBar } = timeScale.options();
		timeScale.applyOptions({ shiftVisibleRangeOnNewBar: false });
		try {
			drawPrices(group, candles, up, down);
			group.volume.setData(volumes.map(({ time, value }) => ({ time, value })));
		} finally {
			timeScale.applyOptions({ shiftVisibleRangeOnNewBar });
		}
		if (fit) rescaleAxes();
	}

	const renderCharts = (candles: CandlePoint[], volumes: VolumePoint[]) => {
		if (!priceChartContainer) return;
		if (!priceChart || !priceSeries || !midpointSeries || !highSeries || !lowSeries || !volumeSeries) return;

		drawPrices({ priceSeries, midpointSeries, highSeries, lowSeries }, candles);

		volumeSeries.setData(volumes);
		syncDrawingManagerAttachment();
	};

	export type ChartRenderOptions = {
		fitContent: boolean;
		preservePriceRange: boolean;
		title?: string;
		chartMode: ChartMode;
		barSizeHours: number;
		indicatorConfigs: IndicatorConfig[];
		marketIndicatorConfigs: MarketIndicatorConfig[];
		indicators: boolean;
	};

	export function render(
		candles: CandlePoint[],
		volumes: VolumePoint[],
		stocks: StockBar[],
		options: ChartRenderOptions
	) {
		latestCandles = candles;
		latestVolumes = volumes;
		latestStocks = stocks;
		activeChartMode = options.chartMode;
		activeBarSizeHours = options.barSizeHours;
		activeIndicatorConfigs = options.indicatorConfigs;
		activeMarketIndicatorConfigs = options.marketIndicatorConfigs;

		if (options.indicators) priceSeries?.applyOptions({ title: options.title });

		const priceScale = priceChart?.priceScale('right');
		const pinnedPriceRange =
			options.fitContent || !options.preservePriceRange ? null : (priceScale?.getVisibleRange() ?? null);

		suppressVisibleRangeLoad = !options.fitContent;
		try {
			renderCharts(candles, volumes);
			if (options.indicators) renderIndicators(candles, volumes);
			if (options.indicators) renderMarketIndicators(stocks);
			if (options.fitContent) rescaleAxes();
			if (pinnedPriceRange) priceScale?.setVisibleRange(pinnedPriceRange);
		} finally {
			suppressVisibleRangeLoad = false;
		}
	}

	export function refreshIndicators(configs: IndicatorConfig[]) {
		if (!priceChart) return;
		const visibleRange = priceChart.timeScale().getVisibleLogicalRange();
		activeIndicatorConfigs = configs;
		renderIndicators(latestCandles, latestVolumes);
		renderMarketIndicators(latestStocks);
		if (visibleRange) priceChart.timeScale().setVisibleLogicalRange(visibleRange);
	}

	export function refreshMarketIndicators(configs: MarketIndicatorConfig[]) {
		if (!priceChart) return;
		const visibleRange = priceChart.timeScale().getVisibleLogicalRange();
		activeMarketIndicatorConfigs = configs;
		renderIndicators(latestCandles, latestVolumes);
		renderMarketIndicators(latestStocks);
		if (visibleRange) priceChart.timeScale().setVisibleLogicalRange(visibleRange);
	}

	export function onModeChange(mode: ChartMode, barSizeHours: number) {
		activeChartMode = mode;
		activeBarSizeHours = barSizeHours;
		syncDrawingManagerAttachment();
		if (latestCandles.length > 0 || latestVolumes.length > 0) {
			renderCharts(latestCandles, latestVolumes);
			rescaleAxes();
		}
	}

	export function applyTimeZone(timeZone: string) {
		activeTimeZone = timeZone;
		if (!priceChart) return;
		priceChart.applyOptions({
			localization: {
				timeFormatter: createChartTimeFormatter(timeZone)
			}
		});
	}

	export function clear() {
		latestCandles = [];
		latestVolumes = [];
		latestStocks = [];
		priceSeries?.setData([]);
		midpointSeries?.setData([]);
		highSeries?.setData([]);
		lowSeries?.setData([]);
		volumeSeries?.setData([]);
		clearIndicatorSeries();
		clearMarketIndicatorSeries();
	}

	export function exportDrawingsJson(): string | null {
		return drawingManager?.exportJSON() ?? null;
	}

	export function importDrawingsJson(text: string) {
		if (!drawingManager) return;
		drawingManager.importJSON(text);
	}

	export function replaceDrawings(raw: string | null) {
		if (!drawingManager) return;
		if (!raw) {
			drawingManager.clear();
			return;
		}
		try {
			drawingManager.importJSON(raw);
		} catch {
			drawingManager.clear();
		}
	}

	export function clearDrawings() {
		drawingManager?.clear();
	}

	onMount(() => {
		if (!priceChartContainer) return;

		activeTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

		priceChart = createChart(priceChartContainer, {
			height: getChartHeight(),
			crosshair: {
				mode: CrosshairMode.Normal,
			},
			layout: {
				background: { type: ColorType.Solid, color: '#0f172a' },
				textColor: '#cbd5e1',
				panes: {
					enableResize: true,
					separatorColor: '#1f2937',
					separatorHoverColor: 'rgba(100, 116, 139, 0.35)'
				}
			},
			grid: {
				vertLines: { color: '#1e293b' },
				horzLines: { color: '#1e293b' }
			},
			rightPriceScale: {
				borderColor: '#334155'
			},
			timeScale: {
				borderColor: '#334155',
				timeVisible: true,
				rightOffset: INITIAL_RIGHT_OFFSET_BARS
			},
			localization: {
				timeFormatter: createChartTimeFormatter(activeTimeZone)
			}
		});

		priceSeries = priceChart.addSeries(CandlestickSeries, {
			upColor: '#22c55e',
			downColor: '#ef4444',
			wickUpColor: '#22c55e',
			wickDownColor: '#ef4444',
			borderVisible: false
		});

		highSeries = priceChart.addSeries(LineSeries, {
			color: 'rgba(125, 211, 252, 0.42)',
			lineWidth: 1,
			lastValueVisible: false,
			priceLineVisible: false,
			visible: true
		});

		lowSeries = priceChart.addSeries(LineSeries, {
			color: 'rgba(125, 211, 252, 0.42)',
			lineWidth: 1,
			lastValueVisible: false,
			priceLineVisible: false,
			visible: true
		});

		midpointSeries = priceChart.addSeries(LineSeries, {
			color: '#7dd3fc',
			lineWidth: 2,
			lastValueVisible: true,
			priceLineVisible: false,
			title: 'Midpoint',
			visible: true
		});

		syncDrawingManagerAttachment();

		volumeSeries = priceChart.addSeries(
			HistogramSeries,
			{
				priceFormat: { type: 'volume' },
				priceScaleId: 'right',
				title: 'Volume'
			},
			1
		);

		const panes = priceChart.panes();
		if (panes.length > 1) {
			panes[0].setStretchFactor(0.74);
			panes[1].setStretchFactor(0.26);
			priceChart.priceScale('right', 1).applyOptions({
				borderColor: '#334155',
				scaleMargins: {
					top: 0.08,
					bottom: 0.08
				}
			});
		}
		reflowPaneSizes();

		const resizeObserver = new ResizeObserver(() => {
			priceChart?.applyOptions({
				width: priceChartContainer?.clientWidth,
				height: getChartHeight()
			});
		});
		resizeObserver.observe(priceChartContainer);
		priceChart.applyOptions({ width: priceChartContainer.clientWidth, height: getChartHeight() });

		const timeScale = priceChart.timeScale();
		let previousRightOffset = timeScale.scrollPosition();
		const onRangeChange = () => {
			const rightOffset = timeScale.scrollPosition();
			const panningRight = rightOffset > previousRightOffset;
			previousRightOffset = rightOffset;
			if (suppressVisibleRangeLoad || loading) return;
			const visibleRange = timeScale.getVisibleRange();
			if (!visibleRange) return;
			const start = toTimestampSeconds(visibleRange.from);
			const end = toTimestampSeconds(visibleRange.to);
			if (start == null || end == null) return;
			onvisiblechange?.({ start, end, panningRight, atRightEdge: rightOffset >= 0 });
		};

		timeScale.subscribeVisibleLogicalRangeChange(onRangeChange);

		return () => {
			window.clearTimeout(drawingPersistTimer);
			const raw = drawingManager?.exportJSON();
			if (raw != null) ondrawingchange?.(raw);
			timeScale.unsubscribeVisibleLogicalRangeChange(onRangeChange);
			resizeObserver.disconnect();
			drawingToolbar?.setManager(null);
			drawingManager?.destroy();
			drawingManager = null;
			attachedDrawingSeries = null;
			clearIndicatorSeries();
			clearMarketIndicatorSeries();
			priceChart?.remove();
			priceChart = null;
			priceSeries = null;
			midpointSeries = null;
			highSeries = null;
			lowSeries = null;
			volumeSeries = null;
		};
	});
</script>

<div class="chart-zone">
	<DrawingToolbar bind:this={drawingToolbar} getChartRoot={() => priceChartContainer ?? null} />
	<div class="chart-stage">
	<div class="chart chart-main" bind:this={priceChartContainer}></div>
	{#if loading}
		<div class="chart-loading" role="status">
			<span class="chart-spinner" aria-hidden="true"></span>
			<span>Loading chart</span>
		</div>
	{/if}
	{#if error}
		<p class="error chart-error">{error}</p>
	{/if}
	</div>
</div>

<style>
	.chart-zone {
		position: relative;
		min-height: 0;
		min-width: 0;
		display: flex;
		overflow: hidden;
		border: 1px solid #263b5f;
		border-radius: 0.72rem;
		background: rgba(3, 8, 20, 0.86);
		box-shadow: inset 0 0 0 1px rgba(70, 96, 136, 0.16);
	}

	.chart-stage {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}

	.chart {
		width: 100%;
		height: 100%;
		min-height: 0;
		background: transparent;
		overflow: hidden;
		cursor: crosshair;
	}

	.chart-main {
		height: 100%;
	}

	.chart-loading {
		position: absolute;
		inset: 0;
		z-index: 4;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		background: #0f172a;
		color: #cbd5e1;
		font-size: 0.9rem;
	}

	.chart-spinner {
		width: 1.7rem;
		height: 1.7rem;
		border: 2px solid #334155;
		border-top-color: #38bdf8;
		border-radius: 50%;
		animation: chart-spin 0.7s linear infinite;
	}

	@keyframes chart-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.chart-error {
		position: absolute;
		top: 0.5rem;
		left: 0.5rem;
		margin: 0;
		padding: 0.3rem 0.44rem;
		border-radius: 0.34rem;
		background: rgba(127, 29, 29, 0.34);
		border: 1px solid rgba(248, 113, 113, 0.45);
	}

	.error {
		color: #fca5a5;
	}
</style>
