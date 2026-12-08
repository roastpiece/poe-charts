<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import {
		CandlestickSeries,
		ColorType,
		CrosshairMode,
		createChart,
		HistogramSeries,
		LineSeries,
		LineStyle,
		type IChartApi,
		type IPaneApi,
		type ISeriesApi,
		type Time
	} from 'lightweight-charts';
	import { createHLCAreaSeries } from '@tradingview/lwc-plugin-hlc-area-series';
	import { DrawingManager, type OHLC } from 'lightweight-charts-drawing';
	import DrawingToolbar from './drawing/DrawingToolbar.svelte';
	import IndicatorLegend from './IndicatorLegend.svelte';
	import { indicatorKey, type ChartIndicator } from './indicatorSettings';
	import type { ChartLayout } from './persistence';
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
		MarketIndicatorConfig,
		StockBar,
		VolumePoint
	} from './types';

	const INITIAL_RIGHT_OFFSET_BARS = 12;

	let {
		loading,
		error,
		toolbar,
		identity,
		mobile,
		drawingToolsOpen,
		drawingActions,
		onclosedrawingtools,
		onvisiblechange,
		ondrawingchange, onpanesizeschange, onconfigureindicator, ontoggleindicator, onremoveindicator
	}: {
		loading: boolean;
		error: string;
		toolbar: Snippet;
		identity: Snippet;
		mobile: boolean;
		drawingToolsOpen: boolean;
		drawingActions: Snippet;
		onclosedrawingtools: () => void;
		onvisiblechange?: (range: { start: number; end: number; panningRight: boolean; atRightEdge: boolean }) => void;
		ondrawingchange?: (raw: string) => void;
		onpanesizeschange: (sizes: ChartLayout['paneSizes']) => void;
		onconfigureindicator: (indicator: ChartIndicator) => void;
		ontoggleindicator: (indicator: ChartIndicator) => void;
		onremoveindicator: (indicator: ChartIndicator) => void;
	} = $props();

	let priceChartContainer: HTMLDivElement | undefined = $state();
	let plotLegend: HTMLElement;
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
	type IndicatorSeries = { update: () => void; remove: () => void };
	const indicatorSeries = new Map<string, { config: ChartIndicator; series: IndicatorSeries }>();
	const indicatorPanes = new Map<string, IPaneApi<Time>>();
	let indicators = $state.raw<ChartIndicator[]>([]);
	let paneBounds = $state.raw<Record<string, { top: number; height: number; width: number }>>({});
	let paneSizes: ChartLayout['paneSizes'] = {};
	let layoutApplied = false;
	let pendingLayout: ChartLayout | undefined;
	let schedulePaneMeasurement = () => {};

	let latestCandles: CandlePoint[] = [];
	let latestVolumes: VolumePoint[] = [];
	let latestStocks: StockBar[] = [];
	let activeChartMode: ChartMode = 'raw-range-candles';
	let activeBarSizeHours = 1;
	let activeTimeZone = 'UTC';
	let suppressVisibleRangeLoad = false;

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
		priceChartContainer?.clientHeight || 420;

	const createTechnicalSeries = (chart: IChartApi, config: IndicatorConfig, paneIndex: number): IndicatorSeries => {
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
			return {
				update: () => {
					const points = calculateBollingerBandsPoints(indicatorBars, config);
					middle.setData(points.middle);
					upper.setData(points.upper);
					lower.setData(points.lower);
				},
				remove: () => { for (const series of [middle, upper, lower]) chart.removeSeries(series); }
			};
		}
		const series = chart.addSeries(LineSeries, {
			...options, color: config.color, lineWidth: 2, lastValueVisible: true
		}, paneIndex);
		return {
			update: () => series.setData(calculateIndicatorPoints(indicatorBars, config)),
			remove: () => chart.removeSeries(series)
		};
	};

	const createMarketSeries = (chart: IChartApi, config: MarketIndicatorConfig, paneIndex: number): IndicatorSeries => {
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
			return {
				update: () => {
					const result = calculateMarketIndicator(latestStocks, config);
					base?.setData(result.baseRange);
					quote?.setData(result.quoteRange);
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
		return {
			update: () => {
				const result = calculateMarketIndicator(latestStocks, config);
				primary.setData(result.primary);
				secondary?.setData(result.secondary);
			},
			remove: () => {
				chart.removeSeries(primary);
				if (secondary) chart.removeSeries(secondary);
			}
		};
	};

	const isOverlay = (indicator: ChartIndicator) => 'placement' in indicator && indicator.placement === 'overlay';
	let indicatorBars: ReturnType<typeof buildSourceBars> = [];

	const updateIndicatorData = () => {
		indicatorBars = indicators.some((indicator) => 'placement' in indicator) ? buildSourceBars(latestCandles, latestVolumes) : [];
		for (const { series } of indicatorSeries.values()) series.update();
	};

	export function applyIndicatorLayout(layout: ChartLayout) {
		indicators = [...layout.technical, ...layout.market];
		const chart = priceChart;
		if (!chart) {
			pendingLayout = layout;
			return;
		}
		const timeScale = chart.timeScale();
		const visibleRange = timeScale.getVisibleLogicalRange();
		const wasSuppressed = suppressVisibleRangeLoad;
		suppressVisibleRangeLoad = true;
		try {
			if (!layoutApplied) {
				chart.panes()[0].setStretchFactor(layout.paneSizes.price ?? 8);
				chart.panes()[1].setStretchFactor(layout.paneSizes.volume ?? 1);
				layoutApplied = true;
			}
			paneSizes = layout.paneSizes;
			const configs = new Map(indicators.map((config) => [indicatorKey(config), config]));
			for (const [key, entry] of indicatorSeries) {
				if (configs.get(key) === entry.config) continue;
				entry.series.remove();
				indicatorSeries.delete(key);
			}
			for (const [key, pane] of indicatorPanes) {
				const config = configs.get(key);
				if (config && !isOverlay(config)) continue;
				chart.removePane(pane.paneIndex());
				indicatorPanes.delete(key);
			}
			let targetIndex = 2;
			for (const [key, config] of configs) {
				let paneIndex = 0;
				if (!isOverlay(config)) {
					let pane = indicatorPanes.get(key);
					if (!pane) {
						pane = chart.addPane(true);
						indicatorPanes.set(key, pane);
						pane.setStretchFactor(paneSizes[key] ?? 1);
						pane.priceScale('right').applyOptions({ scaleMargins: { top: 0.18, bottom: 0.08 } });
					}
					paneIndex = targetIndex++;
					if (pane.paneIndex() !== paneIndex) chart.swapPanes(pane.paneIndex(), paneIndex);
				}
				if (!indicatorSeries.has(key)) {
					const series = 'placement' in config
						? createTechnicalSeries(chart, config, paneIndex)
						: createMarketSeries(chart, config, paneIndex);
					indicatorSeries.set(key, { config, series });
				}
			}
			updateIndicatorData();
			if (visibleRange) timeScale.setVisibleLogicalRange(visibleRange);
			schedulePaneMeasurement();
		} finally {
			suppressVisibleRangeLoad = wasSuppressed;
		}
	}

	const resetPriceScales = () => {
		if (!priceChart) return;
		for (let paneIndex = 0; paneIndex < priceChart.panes().length; paneIndex += 1) {
			priceChart.priceScale('right', paneIndex).setAutoScale(true);
		}
	};

	const freezePriceScale = (paneIndex: number) => {
		priceChart?.priceScale('right', paneIndex).setAutoScale(false);
	};

	const rescaleAxes = () => {
		resetPriceScales();
		priceChart?.timeScale().fitContent();
	};

	type PriceLines = {
		priceSeries: ISeriesApi<'Candlestick'>;
		midpointSeries: ISeriesApi<'Line'>;
		highSeries: ISeriesApi<'Line'>;
		lowSeries: ISeriesApi<'Line'>;
	};

	const drawPrices = ({ priceSeries, midpointSeries, highSeries, lowSeries }: PriceLines,
		candles: CandlePoint[]) => {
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
			const { upColor, downColor } = priceSeries.options();
			priceSeries.setData(toRawRangeCandles(candles, upColor, downColor));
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
		const up = `hsl(${hue}, 89%, 76%)`;
		const down = `hsl(${hue}, 79%, 56%)`;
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
					priceLineVisible: false, color: `hsla(${hue}, 80%, 68%, 0.68)` }, 1)
			};
			comparisons.set(name, group);
			priceChart.priceScale('right').applyOptions({ autoScale: true });
			priceChart.priceScale('right', 1).applyOptions({ autoScale: true });
		}
		const timeScale = priceChart.timeScale();
		const { shiftVisibleRangeOnNewBar } = timeScale.options();
		timeScale.applyOptions({ shiftVisibleRangeOnNewBar: false });
		try {
			drawPrices(group, candles);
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
		if (options.title !== undefined) priceSeries?.applyOptions({ title: options.title });

		const priceScale = priceChart?.priceScale('right');
		// setVisibleRange keeps a range the user already froze by dragging.
		const keepManualPriceRange =
			!options.fitContent &&
			options.preservePriceRange &&
			priceScale != null &&
			!priceScale.options().autoScale;
		const pinnedPriceRange = keepManualPriceRange ? priceScale.getVisibleRange() : null;

		suppressVisibleRangeLoad = !options.fitContent;
		try {
			renderCharts(candles, volumes);
			updateIndicatorData();
			if (options.fitContent) rescaleAxes();
			if (pinnedPriceRange) priceScale?.setVisibleRange(pinnedPriceRange);
		} finally {
			suppressVisibleRangeLoad = false;
		}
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
		updateIndicatorData();
	}

	export function exportDrawingsJson(): string | null {
		return drawingManager?.exportJSON() ?? null;
	}

	export function importDrawingsJson(text: string) {
		if (!drawingManager) return;
		drawingManager.importJSON(text);
	}

	export function replaceDrawings(raw: string | null) {
		window.clearTimeout(drawingPersistTimer);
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
		replaceDrawings(null);
	}

	onMount(() => {
		if (!priceChartContainer) return;

		activeTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
		const container = priceChartContainer;
		const styles = getComputedStyle(container);
		const themeColor = (name: string) => styles.getPropertyValue(name).trim();
		const border = themeColor('--border');
		const valueMarker = themeColor('--control-border');
		const grid = themeColor('--chart-grid');
		const up = themeColor('--positive');
		const down = themeColor('--negative');

		priceChart = createChart(container, {
			height: getChartHeight(),
			crosshair: {
				mode: CrosshairMode.Normal,
			},
			layout: {
				background: { type: ColorType.Solid, color: themeColor('--chart-background') },
				textColor: themeColor('--muted'),
				panes: {
					enableResize: true,
					separatorColor: border,
					separatorHoverColor: 'rgba(167, 143, 101, 0.35)'
				}
			},
			grid: {
				vertLines: { color: grid },
				horzLines: { color: grid }
			},
			rightPriceScale: {
				borderColor: border
			},
			timeScale: {
				borderColor: border,
				timeVisible: true,
				rightOffset: INITIAL_RIGHT_OFFSET_BARS
			},
			localization: {
				timeFormatter: createChartTimeFormatter(activeTimeZone)
			}
		});

		priceSeries = priceChart.addSeries(CandlestickSeries, {
			upColor: up,
			downColor: down,
			wickUpColor: up,
			wickDownColor: down,
			priceLineColor: valueMarker,
			borderVisible: false
		});

		highSeries = priceChart.addSeries(LineSeries, {
			color: '#bd9f7a',
			lineWidth: 1,
			lastValueVisible: false,
			priceLineVisible: false,
			visible: true
		});

		lowSeries = priceChart.addSeries(LineSeries, {
			color: '#bd9f7a',
			lineWidth: 1,
			lastValueVisible: false,
			priceLineVisible: false,
			visible: true
		});

		midpointSeries = priceChart.addSeries(LineSeries, {
			color: '#ffdbab',
			lineWidth: 2,
			lastValueVisible: true,
			priceLineColor: valueMarker,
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
				priceLineColor: valueMarker,
				title: 'Volume'
			},
			1
		);

		const pricePane = priceChart.panes()[0];
		const volumePane = priceChart.panes()[1];
		pricePane.setStretchFactor(8);
		volumePane.setStretchFactor(1);
		volumePane.priceScale('right').applyOptions({
			borderColor: border,
			scaleMargins: { top: 0.08, bottom: 0.08 }
		});
		const priceScale = pricePane.priceScale('right');
		let measurementFrame = 0;
		let observed = new Set<HTMLElement>();
		const measurePanes = () => {
			measurementFrame = 0;
			if (!priceChart) return;
			const containerTop = container.getBoundingClientRect().top;
			const bounds: typeof paneBounds = {};
			const sizes: typeof paneSizes = {};
			const elements = new Set<HTMLElement>();
			for (const [key, pane] of new Map([['price', pricePane], ['volume', volumePane], ...indicatorPanes])) {
				const element = pane.getHTMLElement();
				if (!element) continue;
				elements.add(element);
				bounds[key] = { top: element.getBoundingClientRect().top - containerTop,
					height: pane.getHeight(), width: priceChart.paneSize(pane.paneIndex()).width };
				sizes[key] = pane.getStretchFactor();
			}
			for (const element of observed) if (!elements.has(element)) resizeObserver.unobserve(element);
			for (const element of elements) if (!observed.has(element)) resizeObserver.observe(element);
			observed = elements;
			paneBounds = bounds;
			if (layoutApplied && Object.keys(sizes).length === indicatorPanes.size + 2 &&
				(Object.keys(sizes).length !== Object.keys(paneSizes).length ||
					Object.entries(sizes).some(([key, size]) => paneSizes[key] !== size))) {
				paneSizes = sizes;
				onpanesizeschange(sizes);
			}
			const height = pricePane.getHeight();
			if (!height) return;
			const margins = priceScale.options().scaleMargins;
			const top = Math.min(0.45, Math.max(0.1, (plotLegend.offsetHeight + 16) / height));
			if (Math.abs(top - margins.top) >= 0.005) priceScale.applyOptions({ scaleMargins: { ...margins, top } });
		};
		schedulePaneMeasurement = () => {
			if (!measurementFrame) measurementFrame = window.requestAnimationFrame(measurePanes);
		};
		const resizeObserver = new ResizeObserver((entries) => {
			if (entries.some(({ target }) => target === container) && container.clientWidth && container.clientHeight) {
				priceChart?.resize(container.clientWidth, container.clientHeight);
			}
			schedulePaneMeasurement();
		});
		resizeObserver.observe(container);
		resizeObserver.observe(plotLegend);
		if (pendingLayout) {
			applyIndicatorLayout(pendingLayout);
			pendingLayout = undefined;
		}
		schedulePaneMeasurement();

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

		// The chart only pans a price scale that is already manual. Turn autoscale off
		// before the chart handles the drag, so the first drag freezes that pane.
		let drag: { id: number; x: number; y: number } | null = null;
		const onPointerDown = (event: PointerEvent) => {
			if (event.button !== 0) return;
			drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
		};
		const onPointerMove = (event: PointerEvent) => {
			if (!drag || drag.id !== event.pointerId || !priceChart) return;
			if (event.clientX === drag.x && event.clientY === drag.y) return;
			drag = null;
			const paneIndex = priceChart.panes().findIndex((pane) => pane.getHTMLElement()?.contains(event.target as Node));
			if (paneIndex >= 0) freezePriceScale(paneIndex);
		};
		const endDrag = (event: PointerEvent) => {
			if (drag?.id === event.pointerId) drag = null;
			schedulePaneMeasurement();
		};
		container.addEventListener('pointerdown', onPointerDown, true);
		container.addEventListener('pointermove', onPointerMove, true);
		window.addEventListener('pointerup', endDrag, true);
		container.addEventListener('pointercancel', endDrag, true);

		return () => {
			container.removeEventListener('pointerdown', onPointerDown, true);
			container.removeEventListener('pointermove', onPointerMove, true);
			window.removeEventListener('pointerup', endDrag, true);
			container.removeEventListener('pointercancel', endDrag, true);
			window.clearTimeout(drawingPersistTimer);
			const raw = drawingManager?.exportJSON();
			if (raw != null) ondrawingchange?.(raw);
			timeScale.unsubscribeVisibleLogicalRangeChange(onRangeChange);
			resizeObserver.disconnect();
			window.cancelAnimationFrame(measurementFrame);
			schedulePaneMeasurement = () => {};
			drawingToolbar?.setManager(null);
			drawingManager?.destroy();
			drawingManager = null;
			attachedDrawingSeries = null;
			indicatorSeries.clear();
			indicatorPanes.clear();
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

{#snippet legend(indicator: ChartIndicator)}
	<IndicatorLegend {indicator}
		onconfigure={() => onconfigureindicator(indicator)}
		ontoggle={() => ontoggleindicator(indicator)}
		onremove={() => onremoveindicator(indicator)} />
{/snippet}

<div class="chart-zone">
	{@render toolbar()}
	<div class="plot-area">
		<DrawingToolbar bind:this={drawingToolbar} getChartRoot={() => priceChartContainer ?? null}
			{mobile} open={drawingToolsOpen} actions={drawingActions} onclose={onclosedrawingtools} />
		<div class="chart-stage">
			<div class="plot-overlay">
				<header class="plot-legend" bind:this={plotLegend}>
					{@render identity()}
					{#if indicators.some(isOverlay)}
						<div class="overlay-indicators" style:max-height={paneBounds.price ? `${Math.max(25, paneBounds.price.height - 72)}px` : undefined}>
							{#each indicators.filter(isOverlay) as indicator (indicatorKey(indicator))}
								{@render legend(indicator)}
							{/each}
						</div>
					{/if}
				</header>
				{#if error}<p class="chart-error" role="alert">{error}</p>{/if}
			</div>
			<div class="chart" role="img" aria-labelledby="active-pair-title" aria-describedby="active-pair-rate" bind:this={priceChartContainer}></div>
			{#each indicators.filter((indicator) => !isOverlay(indicator)) as indicator (indicatorKey(indicator))}
				{@const bounds = paneBounds[indicatorKey(indicator)]}
				{#if bounds && bounds.height}
					<div class="pane-legend" style:top={`${bounds.top + 3}px`}
						style:max-width={`${Math.max(0, bounds.width - 12)}px`}>
						{@render legend(indicator)}
					</div>
				{/if}
			{/each}
			{#if loading}
				<div class="chart-loading" role="status">
					<span class="chart-spinner" aria-hidden="true"></span>
					<span>Loading chart</span>
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.chart-zone {
		grid-area: plot;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		display: flex;
		overflow: hidden;
		border: 1px solid var(--border);
		background: var(--chart-background);
	}

	.plot-area { position: relative; display: flex; flex: 1; min-height: 0; min-width: 0; }

	.chart-stage {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}

	.plot-overlay {
		position: absolute;
		z-index: 5;
		inset: 0.4rem auto auto 0.45rem;
		max-width: min(28rem, calc(100% - 4.4rem));
		display: grid;
		justify-items: start;
		pointer-events: none;
	}
	.plot-legend {
		min-width: 0;
		max-width: 100%;
	}

	.overlay-indicators { display: grid; gap: 0.08rem; overflow: auto; pointer-events: auto; width: fit-content; max-width: 100%; }
	.pane-legend { position: absolute; z-index: 5; left: 0.45rem; }

	.chart {
		width: 100%;
		height: 100%;
		min-height: 0;
		background: transparent;
		overflow: hidden;
		cursor: crosshair;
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
		background: var(--chart-background);
		color: var(--muted);
		font-size: 0.9rem;
	}

	.chart-spinner {
		width: 1.7rem;
		height: 1.7rem;
		border: 2px solid var(--border);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: chart-spin 0.7s linear infinite;
	}

	@keyframes chart-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.chart-error {
		margin: 0.3rem 0 0;
		padding: 0.3rem 0.44rem;
		border-radius: 0.34rem;
		background: var(--surface-raised);
		border: 1px solid var(--border);
	}
</style>
