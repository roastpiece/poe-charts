<script lang="ts">
	import { onMount } from 'svelte';
	import {
		CandlestickSeries,
		CrosshairMode,
		ColorType,
		createChart,
		HistogramSeries,
		LineSeries,
		type IChartApi,
		type ISeriesApi,
		type UTCTimestamp,

    LineStyle

	} from 'lightweight-charts';
	import {
		DrawingManager,
		getToolRegistry,
		type Anchor,
		type DrawingToolDefinition,
		type SerializedDrawing
	} from 'lightweight-charts-drawing';

	type MarketValues = {
		lowest_ratio: Record<string, number>;
		highest_ratio: Record<string, number>;
		volume_traded: Record<string, number>;
		highest_stock: Record<string, number>;
		lowest_stock: Record<string, number>;
	};

	type MarketSeriesEntry = {
		timestamp: number;
	} & MarketValues;

	type CandlePoint = {
		time: UTCTimestamp;
		open: number;
		high: number;
		low: number;
		close: number;
	};

	type VolumePoint = {
		time: UTCTimestamp;
		value: number;
		color?: string;
	};

	type ChartMode = 'synthetic-candles' | 'midpoint-range' | 'raw-range-candles';

	type IndicatorType =
		| 'average-price'
		| 'bollinger-bands'
		| 'correlation'
		| 'median-price'
		| 'momentum'
		| 'simple-moving-average'
		| 'percent-change'
		| 'product'
		| 'ratio'
		| 'spread'
		| 'sum'
		| 'weighted-close';

	type IndicatorPlacement = 'overlay' | 'pane';

	type IndicatorSource = 'open' | 'high' | 'low' | 'close' | 'volume';

	type IndicatorConfig = {
		id: number;
		type: IndicatorType;
		placement: IndicatorPlacement;
		source: IndicatorSource;
		compareSource: IndicatorSource;
		length: number;
	};

	type SourceBar = {
		time: UTCTimestamp;
		open: number;
		high: number;
		low: number;
		close: number;
		volume: number;
	};

	type ApiResult = {
		marketId: string;
		marketFile: string;
		marketPair: [string, string];
		start: number;
		end: number;
		from?: number;
		to?: number;
		hours: number;
		data: MarketSeriesEntry[];
		error?: string;
	};

	type OptionsResult = {
		leagues: string[];
		league: string;
		marketPairs?: Array<{
			value: string;
			label: string;
			base: { key: string; path: string; label: string };
			quote: { key: string; path: string; label: string };
		}>;
		marketFiles: string[];
		error?: string;
	};

	type CurrencyOption = {
		key: string;
		path: string;
		label: string;
	};

	type MarketPairOption = {
		value: string;
		label: string;
		base: CurrencyOption;
		quote: CurrencyOption;
	};

	type PairBookmark = {
		baseKey: string;
		quoteKey: string;
	};

	type BaseSearchOption = {
		option: CurrencyOption;
		reverseQuoteLabel?: string;
	};

	type QuoteSearchOption = {
		option: CurrencyOption;
		reverseMatch?: boolean;
	};

	let priceChartContainer: HTMLDivElement;
	let priceChart: IChartApi | null = null;
	let priceSeries: ISeriesApi<'Candlestick'> | null = null;
	let midpointSeries: ISeriesApi<'Line'> | null = null;
	let highSeries: ISeriesApi<'Line'> | null = null;
	let lowSeries: ISeriesApi<'Line'> | null = null;
	let volumeSeries: ISeriesApi<'Histogram'> | null = null;
	let drawingManager: DrawingManager | null = null;
	const indicatorSeries = new Map<number, ISeriesApi<'Line'>[]>();

	let league = $state('Allflame');
	let marketFile = $state('Metadata_Items_Currency_CurrencyRerollRare-Metadata_Items_Currency_CurrencyModValues');
	let hours = $state(168);
	let loading = $state(false);
	let loadingOptions = $state(false);
	let error = $state('');
	let optionError = $state('');
	let leagueOptions = $state<string[]>([]);
	let marketPairs = $state<MarketPairOption[]>([]);
	let baseCurrencyOptions = $state<CurrencyOption[]>([]);
	let quoteCurrencyOptions = $state<CurrencyOption[]>([]);
	let leagueInput = $state('Allflame');
	let baseCurrencyKey = $state('Metadata_Items_Currency_CurrencyRerollRare');
	let quoteCurrencyKey = $state('Metadata_Items_Currency_CurrencyModValues');
	let baseCurrencyInput = $state('');
	let quoteCurrencyInput = $state('');
	let showLeagueOptions = $state(false);
	let showBaseOptions = $state(false);
	let showQuoteOptions = $state(false);
	const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	let selectedTimeZone = $state(browserTimeZone);
	let urlSyncEnabled = false;
	let forcePairReverse = $state(false);
	let autoReverseIfQuoteLower = $state(true);
	let indicatorConfigs = $state<IndicatorConfig[]>([]);
	let nextIndicatorId = 1;
	let pendingIndicatorType = $state<IndicatorType>('simple-moving-average');
	let pendingIndicatorPlacement = $state<IndicatorPlacement>('overlay');
	let drawingToolOptions = $state<DrawingToolDefinition[]>([]);
	let activeDrawingTool = $state('');
	let drawingDataText = $state('');
	let pendingDrawingAnchors = $state<Anchor[]>([]);
	let showDrawingDataModal = $state(false);
	let drawingModalMode = $state<'import' | 'export'>('export');
	let chartMode = $state<ChartMode>('raw-range-candles');
	let pairBookmarks = $state<PairBookmark[]>([]);

	const AUTO_LOAD_MARGIN_SECONDS = 12 * 3600;
	const MIN_AUTO_LOAD_CHUNK_SECONDS = 24 * 3600;
	const INITIAL_RIGHT_OFFSET_BARS = 12;
	const RATIO_OUTLIER_MULTIPLIER = 4;
	const PAIR_BOOKMARKS_STORAGE_KEY = 'poe-charts:pair-bookmarks';
	const PAIR_DRAWINGS_STORAGE_PREFIX = 'poe-charts:pair-drawings';
	const PAIR_INDICATORS_STORAGE_PREFIX = 'poe-charts:pair-indicators';
	const TIMEZONE_OPTIONS = Array.from(
		new Set([
			'UTC',
			browserTimeZone,
			'America/New_York',
			'America/Chicago',
			'America/Los_Angeles',
			'Europe/London',
			'Europe/Berlin',
			'Asia/Tokyo',
			'Australia/Sydney'
		])
	);

	const INDICATOR_TYPES: Array<{ value: IndicatorType; label: string }> = [
		{ value: 'average-price', label: 'Average Price' },
		{ value: 'bollinger-bands', label: 'Bollinger Bands' },
		{ value: 'correlation', label: 'Correlation' },
		{ value: 'median-price', label: 'Median Price' },
		{ value: 'momentum', label: 'Momentum' },
		{ value: 'simple-moving-average', label: 'Simple Moving Average' },
		{ value: 'percent-change', label: 'Percent Change' },
		{ value: 'product', label: 'Product' },
		{ value: 'ratio', label: 'Ratio' },
		{ value: 'spread', label: 'Spread' },
		{ value: 'sum', label: 'Sum' },
		{ value: 'weighted-close', label: 'Weighted Close' }
	];

	const INDICATOR_SOURCES: Array<{ value: IndicatorSource; label: string }> = [
		{ value: 'close', label: 'Close' },
		{ value: 'open', label: 'Open' },
		{ value: 'high', label: 'High' },
		{ value: 'low', label: 'Low' },
		{ value: 'volume', label: 'Volume' }
	];

	const INDICATOR_COLORS = [
		'#f59e0b',
		'#f97316',
		'#10b981',
		'#22d3ee',
		'#60a5fa',
		'#a78bfa',
		'#f43f5e',
		'#84cc16',
		'#eab308',
		'#14b8a6'
	];

	const TOOL_NAME_EXCLUDES = new Set(['Select']);

	let activeBaseCurrency = '';
	let activeQuoteCurrency = '';
	let activeLeague = '';
	let loadedPairBaseCurrency = '';
	let loadedPairQuoteCurrency = '';
	let loadedPairLeague = '';
	let autoPairReversed = $state(false);
	let loadedStart: number | null = null;
	let loadedEnd: number | null = null;
	let requestVersion = 0;
	let latestCandles: CandlePoint[] = [];
	let latestVolumes: VolumePoint[] = [];
	const loadedEntries = new Map<number, MarketSeriesEntry>();
	const inFlightRanges = new Set<string>();

	const indicatorLabelByType = new Map(INDICATOR_TYPES.map((entry) => [entry.value, entry.label]));

	const persistPairBookmarks = () => {
		if (typeof window === 'undefined') return;
		window.localStorage.setItem(
			PAIR_BOOKMARKS_STORAGE_KEY,
			JSON.stringify(pairBookmarks)
		);
	};

	const isPairBookmarked = (baseKey: string, quoteKey: string): boolean => {
		return pairBookmarks.some((entry) => entry.baseKey === baseKey && entry.quoteKey === quoteKey);
	};

	const togglePairBookmark = () => {
		if (!baseCurrencyKey || !quoteCurrencyKey) return;
		if (isPairBookmarked(baseCurrencyKey, quoteCurrencyKey)) {
			pairBookmarks = pairBookmarks.filter(
				(entry) => !(entry.baseKey === baseCurrencyKey && entry.quoteKey === quoteCurrencyKey)
			);
		} else {
			pairBookmarks = [...pairBookmarks, { baseKey: baseCurrencyKey, quoteKey: quoteCurrencyKey }];
		}
		persistPairBookmarks();
	};

	const getBookmarkedPairsForCurrentLeague = (): MarketPairOption[] => {
		if (pairBookmarks.length === 0) return [];
		return pairBookmarks
			.map((bookmark) =>
				marketPairs.find(
					(pair) => pair.base.key === bookmark.baseKey && pair.quote.key === bookmark.quoteKey
				) ?? null
			)
			.filter((pair): pair is MarketPairOption => pair !== null);
	};

	const selectBookmarkedPair = async (pair: MarketPairOption) => {
		baseCurrencyKey = pair.base.key;
		quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
		quoteCurrencyKey = pair.quote.key;
		syncPairSelection();
		await loadDataForSelectedPair();
	};

	const getDrawingsStorageKey = (leagueKey: string, baseKey: string, quoteKey: string): string => {
		return `${PAIR_DRAWINGS_STORAGE_PREFIX}:${leagueKey}:${baseKey}:${quoteKey}`;
	};

	const getIndicatorsStorageKey = (leagueKey: string, baseKey: string, quoteKey: string): string => {
		return `${PAIR_INDICATORS_STORAGE_PREFIX}:${leagueKey}:${baseKey}:${quoteKey}`;
	};

	const importSerializedDrawings = (serialized: SerializedDrawing[]) => {
		if (!drawingManager) return;
		const registry = getToolRegistry();
		drawingManager.importDrawings(serialized, (type, data) => {
			return registry.createDrawing(type, data.id, data.anchors, data.style, data.options);
		});
	};

	const getPersistedPairContext = () => {
		const persistedBase = loadedPairBaseCurrency || activeBaseCurrency || baseCurrencyKey;
		const persistedQuote = loadedPairQuoteCurrency || activeQuoteCurrency || quoteCurrencyKey;
		const persistedLeague = loadedPairLeague || activeLeague || league;
		return {
			persistedBase,
			persistedQuote,
			persistedLeague
		};
	};

	const persistCurrentPairDrawings = () => {
		if (typeof window === 'undefined' || !drawingManager) return;
		const { persistedBase, persistedQuote, persistedLeague } = getPersistedPairContext();
		if (!persistedBase || !persistedQuote || !persistedLeague) return;

		const storageKey = getDrawingsStorageKey(persistedLeague, persistedBase, persistedQuote);
		const drawings = drawingManager.exportDrawings();
		if (drawings.length === 0) {
			window.localStorage.removeItem(storageKey);
			return;
		}

		window.localStorage.setItem(storageKey, JSON.stringify(drawings));
	};

	const persistCurrentPairIndicators = () => {
		if (typeof window === 'undefined') return;
		const { persistedBase, persistedQuote, persistedLeague } = getPersistedPairContext();
		if (!persistedBase || !persistedQuote || !persistedLeague) return;

		const storageKey = getIndicatorsStorageKey(persistedLeague, persistedBase, persistedQuote);
		if (indicatorConfigs.length === 0) {
			window.localStorage.removeItem(storageKey);
			return;
		}

		window.localStorage.setItem(storageKey, JSON.stringify(indicatorConfigs));
	};

	const restoreDrawingsForSelectedPair = () => {
		if (typeof window === 'undefined' || !drawingManager) return;
		if (!baseCurrencyKey || !quoteCurrencyKey || !league) return;

		drawingManager.clearAll();
		const storageKey = getDrawingsStorageKey(league, baseCurrencyKey, quoteCurrencyKey);
		const stored = window.localStorage.getItem(storageKey);
		if (!stored) return;

		try {
			const parsed = JSON.parse(stored) as unknown;
			if (!Array.isArray(parsed)) return;
			importSerializedDrawings(parsed as SerializedDrawing[]);
		} catch {}
	};

	const normalizeIndicatorConfig = (entry: unknown): IndicatorConfig | null => {
		if (!entry || typeof entry !== 'object') return null;
		const record = entry as Partial<IndicatorConfig>;
		if (typeof record.id !== 'number' || !Number.isFinite(record.id)) return null;
		if (typeof record.type !== 'string') return null;
		if (typeof record.placement !== 'string') return null;
		if (typeof record.source !== 'string') return null;
		if (typeof record.compareSource !== 'string') return null;
		if (typeof record.length !== 'number' || !Number.isFinite(record.length)) return null;

		const validType = INDICATOR_TYPES.some((item) => item.value === record.type);
		const validPlacement = record.placement === 'overlay' || record.placement === 'pane';
		const validSource = INDICATOR_SOURCES.some((item) => item.value === record.source);
		const validCompareSource = INDICATOR_SOURCES.some((item) => item.value === record.compareSource);
		if (!validType || !validPlacement || !validSource || !validCompareSource) return null;

		return {
			id: Math.floor(record.id),
			type: record.type,
			placement: record.placement,
			source: record.source,
			compareSource: record.compareSource,
			length: Math.max(1, Math.floor(record.length))
		};
	};

	const restoreIndicatorsForSelectedPair = () => {
		if (typeof window === 'undefined') return;
		if (!baseCurrencyKey || !quoteCurrencyKey || !league) return;

		const storageKey = getIndicatorsStorageKey(league, baseCurrencyKey, quoteCurrencyKey);
		const stored = window.localStorage.getItem(storageKey);
		if (!stored) {
			indicatorConfigs = [];
			nextIndicatorId = 1;
			refreshIndicators();
			return;
		}

		try {
			const parsed = JSON.parse(stored) as unknown;
			if (!Array.isArray(parsed)) {
				indicatorConfigs = [];
				nextIndicatorId = 1;
				refreshIndicators();
				return;
			}

			const restored = parsed
				.map((entry) => normalizeIndicatorConfig(entry))
				.filter((entry): entry is IndicatorConfig => entry !== null)
				.map((entry) => ({
					...entry,
					length: indicatorNeedsLength(entry.type) ? Math.max(1, entry.length) : 1
				}));

			indicatorConfigs = restored;
			nextIndicatorId = restored.reduce((maxId, entry) => Math.max(maxId, entry.id), 0) + 1;
			refreshIndicators();
		} catch {
			indicatorConfigs = [];
			nextIndicatorId = 1;
			refreshIndicators();
		}
	};

	const setDrawingTool = (nextTool: string) => {
		activeDrawingTool = nextTool;
		pendingDrawingAnchors = [];
		drawingManager?.setActiveTool(nextTool || null);
	};

	const stopDrawingTool = () => {
		setDrawingTool('');
	};

	const getActiveDrawingToolLabel = (): string => {
		if (!activeDrawingTool) return 'None';
		return drawingToolOptions.find((tool) => tool.type === activeDrawingTool)?.name ?? activeDrawingTool;
	};

	const syncDrawingManagerAttachment = () => {
		if (!drawingManager || !priceChart || !priceChartContainer) return;
		if (!priceSeries || !midpointSeries) return;
		const targetSeries = chartMode === 'midpoint-range' ? midpointSeries : priceSeries;
		drawingManager.attach(priceChart, targetSeries, priceChartContainer);
	};

	const getRequiredAnchorCount = (): number => {
		if (!activeDrawingTool) return 0;
		return drawingToolOptions.find((tool) => tool.type === activeDrawingTool)?.requiredAnchors ?? 0;
	};

	const handleChartDrawMouseDown = (event: MouseEvent) => {
		if (!activeDrawingTool || !priceChart || !drawingManager || !priceChartContainer) return;
		const anchorSeries = chartMode === 'synthetic-candles' ? priceSeries : midpointSeries;
		if (!anchorSeries) return;
		if (event.button !== 0) return;

		const rect = priceChartContainer.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const time = priceChart.timeScale().coordinateToTime(x);
		const price = anchorSeries.coordinateToPrice(y);
		if (time === null || price === null) return;

		event.preventDefault();
		event.stopPropagation();

		const nextAnchors = [...pendingDrawingAnchors, { time, price } as Anchor];
		const requiredAnchors = getRequiredAnchorCount();
		if (requiredAnchors <= 0) {
			pendingDrawingAnchors = [];
			return;
		}

		if (nextAnchors.length < requiredAnchors) {
			pendingDrawingAnchors = nextAnchors;
			return;
		}

		const id = `draw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		const drawing = getToolRegistry().createDrawing(activeDrawingTool, id, nextAnchors);
		if (drawing) {
			drawingManager.addDrawing(drawing);
			drawingManager.selectDrawing(id);
			// Exit draw mode after placement so existing drawings can be selected/edited immediately.
			stopDrawingTool();
			persistCurrentPairDrawings();
		}
		pendingDrawingAnchors = [];
	};

	const clearDrawings = () => {
		if (!drawingManager) return;
		drawingManager.clearAll();
		persistCurrentPairDrawings();
	};

	const exportDrawings = () => {
		if (!drawingManager) return;
		const drawings = drawingManager.exportDrawings();
		drawingDataText = JSON.stringify(drawings, null, 2);
		drawingModalMode = 'export';
		showDrawingDataModal = true;
	};

	const openImportDrawings = () => {
		drawingModalMode = 'import';
		showDrawingDataModal = true;
	};

	const importDrawings = () => {
		if (!drawingManager) return;
		if (!drawingDataText.trim()) return;

		try {
			const parsed = JSON.parse(drawingDataText) as SerializedDrawing[];
			if (!Array.isArray(parsed)) return;

			importSerializedDrawings(parsed);
			persistCurrentPairDrawings();
		} catch {}
	};

	const closeDrawingModal = () => {
		showDrawingDataModal = false;
	};

	const uniqueByKey = <T extends { key: string }>(items: T[]): T[] => {
		const seen = new Set<string>();
		const result: T[] = [];
		for (const item of items) {
			if (seen.has(item.key)) continue;
			seen.add(item.key);
			result.push(item);
		}
		return result;
	};

	const getQuoteOptions = (baseKey: string): CurrencyOption[] => {
		return uniqueByKey(
			marketPairs
				.filter((pair) => pair.base.key === baseKey)
				.map((pair) => pair.quote)
				.sort((a, b) => a.label.localeCompare(b.label))
		);
	};

	const getReverseQuoteOptions = (baseKey: string): CurrencyOption[] => {
		return uniqueByKey(
			marketPairs
				.filter((pair) => pair.quote.key === baseKey)
				.map((pair) => pair.base)
				.sort((a, b) => a.label.localeCompare(b.label))
		);
	};

	const hydrateSelectionFromUrl = () => {
		if (typeof window === 'undefined') return;
		const url = new URL(window.location.href);
		const leagueParam = url.searchParams.get('league');
		const baseParam = url.searchParams.get('base');
		const quoteParam = url.searchParams.get('quote');

		if (leagueParam && leagueParam.length > 0) {
			league = leagueParam;
			leagueInput = leagueParam;
		}

		if (baseParam && baseParam.length > 0) {
			baseCurrencyKey = baseParam;
		}

		if (quoteParam && quoteParam.length > 0) {
			quoteCurrencyKey = quoteParam;
		}
	};

	const syncSelectionToUrl = () => {
		if (typeof window === 'undefined' || !urlSyncEnabled) return;
		const url = new URL(window.location.href);
		url.searchParams.set('league', league);
		url.searchParams.set('base', baseCurrencyKey);
		url.searchParams.set('quote', quoteCurrencyKey);
		window.history.replaceState(window.history.state, '', url);
	};

	const formatCurrencyDisplay = (option: CurrencyOption): string => option.label;

	const optionSearchText = (option: CurrencyOption): string => `${option.label} ${option.key}`.toLowerCase();

	const filteredLeagueOptions = (): string[] => {
		const query = leagueInput.trim().toLowerCase();
		if (!query) return leagueOptions.slice(0, 100);
		return leagueOptions.filter((entry) => entry.toLowerCase().includes(query)).slice(0, 100);
	};

	const filteredBaseCurrencyOptions = (): BaseSearchOption[] => {
		const query = baseCurrencyInput.trim().toLowerCase();
		if (!query) {
			return baseCurrencyOptions.slice(0, 120).map((option) => ({ option }));
		}

		const rankedOptions = new Map<string, BaseSearchOption>();

		for (const option of baseCurrencyOptions) {
			if (!optionSearchText(option).includes(query)) continue;
			rankedOptions.set(option.key, { option });
		}

		for (const pair of marketPairs) {
			if (!optionSearchText(pair.quote).includes(query)) continue;
			if (rankedOptions.has(pair.base.key)) continue;
			rankedOptions.set(pair.base.key, {
				option: pair.base,
				reverseQuoteLabel: pair.quote.label
			});
		}

		return Array.from(rankedOptions.values()).slice(0, 120);
	};

	const filteredQuoteCurrencyOptions = (): QuoteSearchOption[] => {
		const directOptions = quoteCurrencyOptions.map((option) => ({ option }));
		const reverseOptions = getReverseQuoteOptions(baseCurrencyKey).map((option) => ({
			option,
			reverseMatch: true
		}));

		const mergedOptions = new Map<string, QuoteSearchOption>();
		for (const entry of directOptions) {
			mergedOptions.set(entry.option.key, entry);
		}
		for (const entry of reverseOptions) {
			if (mergedOptions.has(entry.option.key)) continue;
			mergedOptions.set(entry.option.key, entry);
		}

		const allOptions = Array.from(mergedOptions.values());
		const query = quoteCurrencyInput.trim().toLowerCase();
		if (!query) return allOptions.slice(0, 120);
		return allOptions.filter((entry) => optionSearchText(entry.option).includes(query)).slice(0, 120);
	};

	const resolveQuoteOptionFromInput = (
		input: string,
		options: QuoteSearchOption[]
	): QuoteSearchOption | null => {
		const normalized = input.trim();
		if (!normalized) return null;

		const byKey = options.find((entry) => entry.option.key === normalized);
		if (byKey) return byKey;

		const bracketMatch = normalized.match(/\[([^\]]+)\]\s*$/);
		if (bracketMatch?.[1]) {
			const byBracketKey = options.find((entry) => entry.option.key === bracketMatch[1]);
			if (byBracketKey) return byBracketKey;
		}

		const byLabel = options.find(
			(entry) => entry.option.label.toLowerCase() === normalized.toLowerCase()
		);
		return byLabel ?? null;
	};

	const resolveCurrencyKeyFromInput = (input: string, options: CurrencyOption[]): string | null => {
		const normalized = input.trim();
		if (!normalized) return null;

		const byKey = options.find((entry) => entry.key === normalized);
		if (byKey) return byKey.key;

		const bracketMatch = normalized.match(/\[([^\]]+)\]\s*$/);
		if (bracketMatch?.[1]) {
			const byBracketKey = options.find((entry) => entry.key === bracketMatch[1]);
			if (byBracketKey) return byBracketKey.key;
		}

		const byLabel = options.find((entry) => entry.label.toLowerCase() === normalized.toLowerCase());
		return byLabel?.key ?? null;
	};

	const syncCurrencyInputs = () => {
		const selectedBase = baseCurrencyOptions.find((entry) => entry.key === baseCurrencyKey);
		const selectedQuote = quoteCurrencyOptions.find((entry) => entry.key === quoteCurrencyKey);

		baseCurrencyInput = selectedBase ? formatCurrencyDisplay(selectedBase) : baseCurrencyKey;
		quoteCurrencyInput = selectedQuote ? formatCurrencyDisplay(selectedQuote) : quoteCurrencyKey;
		leagueInput = league;
	};

	const syncPairSelection = () => {
		if (marketPairs.length === 0) {
			baseCurrencyOptions = [];
			quoteCurrencyOptions = [];
			baseCurrencyKey = '';
			quoteCurrencyKey = '';
			baseCurrencyInput = '';
			quoteCurrencyInput = '';
			marketFile = '';
			return;
		}

		baseCurrencyOptions = uniqueByKey(
			marketPairs.map((pair) => pair.base).sort((a, b) => a.label.localeCompare(b.label))
		);

		if (!baseCurrencyOptions.some((entry) => entry.key === baseCurrencyKey)) {
			baseCurrencyKey = baseCurrencyOptions[0]?.key ?? '';
		}

		quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
		if (!quoteCurrencyOptions.some((entry) => entry.key === quoteCurrencyKey)) {
			quoteCurrencyKey = quoteCurrencyOptions[0]?.key ?? '';
		}

		const selectedPair = marketPairs.find(
			(entry) => entry.base.key === baseCurrencyKey && entry.quote.key === quoteCurrencyKey
		);

		if (!selectedPair) {
			const firstForBase = marketPairs.find((entry) => entry.base.key === baseCurrencyKey) ?? marketPairs[0];
			baseCurrencyKey = firstForBase.base.key;
			quoteCurrencyKey = firstForBase.quote.key;
			marketFile = firstForBase.value;
			quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
			syncCurrencyInputs();
			syncSelectionToUrl();
			return;
		}

		marketFile = selectedPair.value;
		syncCurrencyInputs();
		syncSelectionToUrl();
	};

	const onBaseCurrencyChange = () => {
		quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
		quoteCurrencyKey = '';
		quoteCurrencyInput = '';
		marketFile = '';
		syncSelectionToUrl();
	};

	const onQuoteCurrencyChange = async () => {
		if (!quoteCurrencyKey) return;
		syncPairSelection();
		if (!marketFile) return;
		await loadDataForSelectedPair();
	};

	const loadDataForSelectedPair = async () => {
		const hasLoadedPairContext = Boolean(
			loadedPairLeague && loadedPairBaseCurrency && loadedPairQuoteCurrency
		);
		if (hasLoadedPairContext) {
			persistCurrentPairDrawings();
			persistCurrentPairIndicators();
		}
		await loadData();
		loadedPairLeague = league;
		loadedPairBaseCurrency = baseCurrencyKey;
		loadedPairQuoteCurrency = quoteCurrencyKey;
		restoreDrawingsForSelectedPair();
		restoreIndicatorsForSelectedPair();
	};

	const onBaseCurrencyInputChange = () => {
		const resolvedKey = resolveCurrencyKeyFromInput(baseCurrencyInput, baseCurrencyOptions);
		if (!resolvedKey) {
			syncCurrencyInputs();
			return;
		}

		baseCurrencyKey = resolvedKey;
		showBaseOptions = false;
		onBaseCurrencyChange();
	};

	const onQuoteCurrencyInputChange = () => {
		const resolvedOption = resolveQuoteOptionFromInput(
			quoteCurrencyInput,
			filteredQuoteCurrencyOptions()
		);
		if (!resolvedOption) {
			syncCurrencyInputs();
			return;
		}

		selectQuoteCurrencyOption(resolvedOption);
	};

	const onLeagueInputChange = async () => {
		const normalized = leagueInput.trim();
		if (!normalized) {
			leagueInput = league;
			showLeagueOptions = false;
			return;
		}

		const matched = leagueOptions.find((entry) => entry.toLowerCase() === normalized.toLowerCase());
		if (!matched) {
			leagueInput = league;
			showLeagueOptions = false;
			return;
		}

		league = matched;
		leagueInput = matched;
		showLeagueOptions = false;
		await onLeagueChange();
	};

	const onLeagueInputKeyDown = async (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			const matches = filteredLeagueOptions();
			if (matches.length > 0) {
				await selectLeagueOption(matches[0]);
				return;
			}
			await onLeagueInputChange();
			return;
		}

		if (event.key === 'Escape') {
			showLeagueOptions = false;
			leagueInput = league;
		}
	};

	const selectLeagueOption = async (value: string) => {
		league = value;
		leagueInput = value;
		showLeagueOptions = false;
		await onLeagueChange();
	};

	const selectBaseCurrencyOption = (option: CurrencyOption) => {
		baseCurrencyKey = option.key;
		baseCurrencyInput = option.label;
		showBaseOptions = false;
		onBaseCurrencyChange();
	};

	const onBaseCurrencyInputKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			const matches = filteredBaseCurrencyOptions();
			if (matches.length > 0) {
				selectBaseCurrencyOption(matches[0].option);
				return;
			}
			onBaseCurrencyInputChange();
			return;
		}

		if (event.key === 'Escape') {
			showBaseOptions = false;
			syncCurrencyInputs();
		}
	};

	const selectQuoteCurrencyOption = (option: QuoteSearchOption) => {
		const currentBaseKey = baseCurrencyKey;
		if (option.reverseMatch) {
			baseCurrencyKey = option.option.key;
			quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
			quoteCurrencyKey = currentBaseKey;
			quoteCurrencyInput = option.option.label;
			showQuoteOptions = false;
			void onQuoteCurrencyChange();
			return;
		}

		quoteCurrencyKey = option.option.key;
		quoteCurrencyInput = option.option.label;
		showQuoteOptions = false;
		void onQuoteCurrencyChange();
	};

	const onQuoteCurrencyInputKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			const matches = filteredQuoteCurrencyOptions();
			if (matches.length > 0) {
				selectQuoteCurrencyOption(matches[0]);
				return;
			}
			onQuoteCurrencyInputChange();
			return;
		}

		if (event.key === 'Escape') {
			showQuoteOptions = false;
			syncCurrencyInputs();
		}
	};

	const getValueByKey = (record: Record<string, number> | undefined, key: string): number | undefined => {
		if (!record) return undefined;
		const direct = record[key];
		if (typeof direct === 'number') return direct;

		const targetKey = key.toLowerCase();
		for (const [entryKey, value] of Object.entries(record)) {
			if (entryKey.toLowerCase() === targetKey) return value;
		}

		return undefined;
	};

	const toUtcMillis = (time: unknown): number | null => {
		if (typeof time === 'number' && Number.isFinite(time)) {
			return Math.floor(time * 1000);
		}

		if (
			time &&
			typeof time === 'object' &&
			'year' in time &&
			'month' in time &&
			'day' in time
		) {
			const year = Number((time as { year: unknown }).year);
			const month = Number((time as { month: unknown }).month);
			const day = Number((time as { day: unknown }).day);
			if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
				return Date.UTC(year, month - 1, day);
			}
		}

		return null;
	};

	const createChartTimeFormatter = (timeZone: string) => {
		const formatter = new Intl.DateTimeFormat('en-GB', {
			timeZone,
			year: '2-digit',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		});

		return (time: unknown): string => {
			const millis = toUtcMillis(time);
			if (millis == null) return '';
			return formatter.format(new Date(millis));
		};
	};

	const applyTimeZoneToChart = () => {
		if (!priceChart) return;
		priceChart.applyOptions({
			localization: {
				timeFormatter: createChartTimeFormatter(selectedTimeZone)
			}
		});
	};

	const onTimeZoneChange = () => {
		applyTimeZoneToChart();
	};

	const getRatioBounds = (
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

		const canUseReference =
			typeof referenceRate === 'number' && Number.isFinite(referenceRate) && referenceRate > 0;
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
					? [
							...rates
						].sort(
							(a, b) => Math.abs(a - (referenceRate as number)) - Math.abs(b - (referenceRate as number))
						)
						.slice(0, 1)
					: rates;

		if (usableRates.length === 0) return null;
		if (usableRates.length === 1) return { low: usableRates[0], high: usableRates[0] };
		const low = Math.min(...usableRates);
		const high = Math.max(...usableRates);
		return { low, high };
	};

	const getRepresentativeRate = (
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

	const buildRangeLineData = (candles: CandlePoint[]) => {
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

	const renderCharts = (candles: CandlePoint[], volumes: VolumePoint[], fitContent = true) => {
		if (!priceChartContainer) return;
		if (!priceChart || !priceSeries || !midpointSeries || !highSeries || !lowSeries || !volumeSeries) return;

		if (chartMode === 'synthetic-candles') {
			priceSeries.applyOptions({ visible: true });
			midpointSeries.applyOptions({ visible: false });
			highSeries.applyOptions({ visible: false });
			lowSeries.applyOptions({ visible: false });
			priceSeries.setData(candles);
			midpointSeries.setData([]);
			highSeries.setData([]);
			lowSeries.setData([]);
		} else if (chartMode === 'raw-range-candles') {
			priceSeries.applyOptions({ visible: true });
			midpointSeries.applyOptions({ visible: false });
			highSeries.applyOptions({ visible: false });
			lowSeries.applyOptions({ visible: false });
			let previousMidpoint: number | null = null;
			const rawRangeCandles = candles.map((candle) => {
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
			priceSeries.setData(rawRangeCandles);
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

		volumeSeries.setData(volumes);
		syncDrawingManagerAttachment();

		if (fitContent) {
			priceChart.timeScale().fitContent();
			priceChart.applyOptions({
				timeScale: {
					rightOffset: INITIAL_RIGHT_OFFSET_BARS
				}
			});
		}
	};

	const onChartModeChange = () => {
		syncDrawingManagerAttachment();
		if (latestCandles.length > 0 || latestVolumes.length > 0) {
			renderCharts(latestCandles, latestVolumes, false);
		}
	};

	const getChartHeight = (): number =>
		Math.max(420, priceChartContainer?.clientHeight || Math.floor(window.innerHeight - 250));

	const indicatorNeedsLength = (type: IndicatorType): boolean => {
		return (
			type === 'simple-moving-average' ||
			type === 'momentum' ||
			type === 'percent-change' ||
			type === 'correlation' ||
			type === 'bollinger-bands'
		);
	};

	const indicatorNeedsComparison = (type: IndicatorType): boolean => {
		return type === 'correlation' || type === 'product' || type === 'ratio' || type === 'spread' || type === 'sum';
	};

	const indicatorDisplayName = (type: IndicatorType): string => indicatorLabelByType.get(type) ?? type;

	const sourceValue = (bar: SourceBar, source: IndicatorSource): number => {
		return bar[source];
	};

	const buildSourceBars = (candles: CandlePoint[], volumes: VolumePoint[]): SourceBar[] => {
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

	const calculateIndicatorPoints = (bars: SourceBar[], config: IndicatorConfig): VolumePoint[] => {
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

	const calculateBollingerBandsPoints = (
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

	const clearIndicatorSeries = () => {
		if (!priceChart) return;
		for (const seriesGroup of indicatorSeries.values()) {
			for (const series of seriesGroup) {
				priceChart.removeSeries(series);
			}
		}
		indicatorSeries.clear();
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

		clearIndicatorSeries();
		if (indicatorConfigs.length === 0) {
			reflowPaneSizes();
			return;
		}

		const bars = buildSourceBars(candles, volumes);
		let nextPaneIndex = 2;

		indicatorConfigs.forEach((config, configIndex) => {
			const paneIndex = config.placement === 'pane' ? nextPaneIndex++ : 0;
			const color = INDICATOR_COLORS[configIndex % INDICATOR_COLORS.length];

			if (config.type === 'bollinger-bands') {
				const bands = calculateBollingerBandsPoints(bars, config);
				if (bands.middle.length === 0) return;

				const middleSeries = chart.addSeries(
					LineSeries,
					{
						//color,
						color: 'rgba(226, 232, 240, 0.85)',
						lineWidth: 1,
						lineStyle: LineStyle.LargeDashed,
						priceLineVisible: false,
						lastValueVisible: false,
						crosshairMarkerVisible: false,
						//title: `${indicatorDisplayName(config.type)} Middle`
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
						crosshairMarkerVisible: false,
						//title: `${indicatorDisplayName(config.type)} Upper`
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
						crosshairMarkerVisible: false,
						//title: `${indicatorDisplayName(config.type)} Lower`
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

	const refreshIndicators = () => {
		if (!priceChart) return;
		renderIndicators(latestCandles, latestVolumes);
	};

	const addIndicator = () => {
		const needsLength = indicatorNeedsLength(pendingIndicatorType);
		const indicator: IndicatorConfig = {
			id: nextIndicatorId++,
			type: pendingIndicatorType,
			placement: pendingIndicatorPlacement,
			source: 'close',
			compareSource: 'volume',
			length: needsLength ? 20 : 1
		};

		indicatorConfigs = [...indicatorConfigs, indicator];
		refreshIndicators();
		persistCurrentPairIndicators();
	};

	const removeIndicator = (indicatorId: number) => {
		indicatorConfigs = indicatorConfigs.filter((entry) => entry.id !== indicatorId);
		refreshIndicators();
		persistCurrentPairIndicators();
	};

	const updateIndicator = (indicatorId: number, patch: Partial<IndicatorConfig>) => {
		indicatorConfigs = indicatorConfigs.map((entry) => {
			if (entry.id !== indicatorId) return entry;
			const next = { ...entry, ...patch };
			if (!indicatorNeedsLength(next.type)) next.length = 1;
			return next;
		});
		refreshIndicators();
		persistCurrentPairIndicators();
	};

	const refreshVisualization = () => {
		if (loadedEntries.size === 0) return;
		rebuildSeriesFromLoadedEntries(false);
	};

	const resetLoadedData = () => {
		loadedEntries.clear();
		loadedStart = null;
		loadedEnd = null;
		activeLeague = '';
		activeBaseCurrency = '';
		activeQuoteCurrency = '';
		latestCandles = [];
		latestVolumes = [];
		priceSeries?.setData([]);
		midpointSeries?.setData([]);
		highSeries?.setData([]);
		lowSeries?.setData([]);
		volumeSeries?.setData([]);
		clearIndicatorSeries();
	};

	const toTimestampSeconds = (value: unknown): number | null => {
		if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value);
		if (typeof value === 'string') {
			const parsed = Date.parse(value);
			return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
		}
		if (value && typeof value === 'object' && 'year' in value && 'month' in value && 'day' in value) {
			const year = Number((value as { year: unknown }).year);
			const month = Number((value as { month: unknown }).month);
			const day = Number((value as { day: unknown }).day);
			if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
				return Math.floor(Date.UTC(year, month - 1, day) / 1000);
			}
		}

		return null;
	};

	const rebuildSeriesFromLoadedEntries = (fitContent = false) => {
		if (!activeBaseCurrency || !activeQuoteCurrency) return;

		const allEntries = Array.from(loadedEntries.values()).sort((a, b) => a.timestamp - b.timestamp);
		if (allEntries.length === 0) {
			renderCharts([], [], fitContent);
			loadedStart = null;
			loadedEnd = null;
			return;
		}

		loadedStart = allEntries[0].timestamp;
		loadedEnd = allEntries[allEntries.length - 1].timestamp;

		const representativeRate = getRepresentativeRate(allEntries, activeBaseCurrency, activeQuoteCurrency);
		autoPairReversed = Boolean(autoReverseIfQuoteLower && representativeRate != null && representativeRate < 1);
		const shouldReverse = forcePairReverse || autoPairReversed;
		const chartBaseCurrency = shouldReverse ? activeQuoteCurrency : activeBaseCurrency;
		const chartQuoteCurrency = shouldReverse ? activeBaseCurrency : activeQuoteCurrency;

		const referenceRate = getRepresentativeRate(allEntries, activeBaseCurrency, activeQuoteCurrency);
		let previousClose: number | null = referenceRate;
		const chartPoints: CandlePoint[] = allEntries
			.map((entry) => {
				const bounds = getRatioBounds(
					entry,
					chartBaseCurrency,
					chartQuoteCurrency,
					previousClose ?? referenceRate
				);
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
					color: 'rgba(14, 165, 233, 0.65)'
				};
			})
			.filter((point): point is VolumePoint => point !== null);

		latestCandles = chartPoints;
		latestVolumes = volumePoints;

		
		priceSeries?.applyOptions({
			title: shouldReverse
				? baseCurrencyOptions.find(o => o.key === baseCurrencyKey)?.label
				: quoteCurrencyOptions.find(o => o.key === quoteCurrencyKey)?.label
		})


		renderCharts(chartPoints, volumePoints, fitContent);
		renderIndicators(chartPoints, volumePoints);
	};

	const fetchRange = async (
		start: number,
		end: number,
		options: { fitContent?: boolean; currentRequestVersion: number }
	): Promise<boolean> => {
		if (!marketFile) return false;
		if (start > end) return false;
		if (options.currentRequestVersion !== requestVersion) return false;

		const rangeKey = `${league}:${marketFile}:${start}:${end}`;
		if (inFlightRanges.has(rangeKey)) return false;
		inFlightRanges.add(rangeKey);

		try {
			const query = new URLSearchParams({
				league,
				marketFile,
				start: String(start),
				end: String(end)
			});

			const response = await fetch(`/api/market-series?${query.toString()}`);
			const payload = (await response.json()) as ApiResult;

			if (options.currentRequestVersion !== requestVersion) return false;

			if (!response.ok) {
				error = payload.error ?? 'Request failed.';
				return false;
			}

			activeBaseCurrency = payload.marketPair[0] ?? activeBaseCurrency;
			activeQuoteCurrency = payload.marketPair[1] ?? activeQuoteCurrency;
			activeLeague = league;
			for (const entry of payload.data) loadedEntries.set(entry.timestamp, entry);

			rebuildSeriesFromLoadedEntries(Boolean(options.fitContent));
			return true;
		} finally {
			inFlightRanges.delete(rangeKey);
		}
	};

	const loadData = async () => {
		if (!marketFile) {
			error = 'No market file selected.';
			return;
		}

		loading = true;
		error = '';

		requestVersion += 1;
		const currentRequestVersion = requestVersion;
		resetLoadedData();

		const end = Math.floor(Date.now() / 1000);
		const start = end - hours * 3600;
		const loaded = await fetchRange(start, end, {
			fitContent: true,
			currentRequestVersion
		});

		if (loaded && loadedEntries.size === 0) {
			error =
				'No data returned for that pair/league in the selected time window. Try a different market or more hours.';
		}

		loading = false;
	};

	const maybeLoadMoreForVisibleRange = async () => {
		if (!priceChart || loading) return;
		if (loadedStart == null || loadedEnd == null) return;

		const visibleRange = priceChart.timeScale().getVisibleRange();
		if (!visibleRange) return;

		const visibleStart = toTimestampSeconds(visibleRange.from);
		const visibleEnd = toTimestampSeconds(visibleRange.to);
		if (visibleStart == null || visibleEnd == null) return;

		const currentRequestVersion = requestVersion;
		const chunkSeconds = Math.max(hours * 3600, MIN_AUTO_LOAD_CHUNK_SECONDS);

		if (visibleStart <= loadedStart + AUTO_LOAD_MARGIN_SECONDS) {
			const extraEnd = loadedStart - 3600;
			const extraStart = extraEnd - chunkSeconds;
			if (extraStart <= extraEnd) {
				await fetchRange(extraStart, extraEnd, {
					fitContent: false,
					currentRequestVersion
				});
			}
		}

		if (visibleEnd >= loadedEnd - AUTO_LOAD_MARGIN_SECONDS) {
			const extraStart = loadedEnd + 3600;
			const extraEnd = extraStart + chunkSeconds;
			await fetchRange(extraStart, extraEnd, {
				fitContent: false,
				currentRequestVersion
			});
		}
	};

	const loadOptions = async (nextLeague?: string) => {
		loadingOptions = true;
		optionError = '';

		const params = new URLSearchParams();
		if (nextLeague) params.set('league', nextLeague);

		const response = await fetch(`/api/market-options?${params.toString()}`);
		const payload = (await response.json()) as OptionsResult;

		if (!response.ok) {
			optionError = payload.error ?? 'Failed to load market options.';
			loadingOptions = false;
			return false;
		}

		leagueOptions = payload.leagues;
		league = payload.league;
		leagueInput = league;
		marketPairs = payload.marketPairs ?? [];
		if (marketPairs.length === 0) {
			marketPairs = payload.marketFiles
				.map((entry) => {
					const separatorIndex = entry.indexOf('-');
					if (separatorIndex <= 0 || separatorIndex >= entry.length - 1) return null;
					const left = entry.slice(0, separatorIndex);
					const right = entry.slice(separatorIndex + 1);
					return {
						value: entry,
						label: entry,
						base: { key: left, path: left.replaceAll('_', '/'), label: left },
						quote: { key: right, path: right.replaceAll('_', '/'), label: right }
					};
				})
				.filter((entry): entry is MarketPairOption => entry !== null);
		}

		syncPairSelection();

		loadingOptions = false;
		return true;
	};

	const onLeagueChange = async () => {
		const loaded = await loadOptions(league);
		if (!loaded) return;
		if (!marketFile) {
			error = 'No market files available for selected league.';
			return;
		}
		void loadDataForSelectedPair();
	};

	onMount(() => {
		hydrateSelectionFromUrl();
		urlSyncEnabled = true;

		try {
			const storedBookmarks = window.localStorage.getItem(PAIR_BOOKMARKS_STORAGE_KEY);
			if (storedBookmarks) {
				const parsed = JSON.parse(storedBookmarks) as unknown;
				if (Array.isArray(parsed)) {
					pairBookmarks = parsed.filter(
						(entry): entry is PairBookmark =>
							typeof entry === 'object' &&
							entry !== null &&
							typeof (entry as { baseKey?: unknown }).baseKey === 'string' &&
							typeof (entry as { quoteKey?: unknown }).quoteKey === 'string'
					);
				}
			}
		} catch {
			pairBookmarks = [];
		}

		const onGlobalKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && activeDrawingTool) {
				pendingDrawingAnchors = [];
				stopDrawingTool();
			}
		};
		const onChartMouseUp = () => {
			persistCurrentPairDrawings();
		};
		window.addEventListener('keydown', onGlobalKeyDown);

		priceChart = createChart(priceChartContainer, {
			height: getChartHeight(),
			crosshair: {
				mode: CrosshairMode.MagnetOHLC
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
				timeVisible: true
			},
			localization: {
				timeFormatter: createChartTimeFormatter(selectedTimeZone)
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

		drawingManager = new DrawingManager();
		syncDrawingManagerAttachment();
		priceChartContainer.addEventListener('mousedown', handleChartDrawMouseDown, true);
		priceChartContainer.addEventListener('mouseup', onChartMouseUp, true);
		drawingToolOptions = getToolRegistry()
			.getAll()
			.filter((tool) => !TOOL_NAME_EXCLUDES.has(tool.name))
			.sort((a, b) => a.name.localeCompare(b.name));

		volumeSeries = priceChart.addSeries(
			HistogramSeries,
			{
			priceFormat: { type: 'volume' },
			priceScaleId: 'right'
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
				width: priceChartContainer.clientWidth,
				height: getChartHeight()
			});
		});
		resizeObserver.observe(priceChartContainer);
		priceChart.applyOptions({ width: priceChartContainer.clientWidth, height: getChartHeight() });

		const onRangeChange = () => {
			void maybeLoadMoreForVisibleRange();
		};

		priceChart.timeScale().subscribeVisibleTimeRangeChange(onRangeChange);

		void (async () => {
			const loaded = await loadOptions(league);
			if (!loaded || !marketFile) return;
			syncSelectionToUrl();
			await loadDataForSelectedPair();
		})();

		return () => {
			persistCurrentPairDrawings();
			persistCurrentPairIndicators();
			window.removeEventListener('keydown', onGlobalKeyDown);
			priceChartContainer.removeEventListener('mousedown', handleChartDrawMouseDown, true);
			priceChartContainer.removeEventListener('mouseup', onChartMouseUp, true);
			priceChart?.timeScale().unsubscribeVisibleTimeRangeChange(onRangeChange);
			resizeObserver.disconnect();
			drawingManager?.detach();
			drawingManager = null;
			clearIndicatorSeries();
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

<main class="page">
	<div class="app-shell">
		<aside class="control-panel">
			<header class="panel-header">
				<h1>POE Currency Chart</h1>
				<p>Local market files with live indicators and drawing tools.</p>
			</header>

			<form
				class="controls"
				onsubmit={(event) => {
					event.preventDefault();
					void loadDataForSelectedPair();
				}}
			>
		<label>
			League
			<div class="search-combobox">
				<input
					type="search"
					bind:value={leagueInput}
					onfocus={() => (showLeagueOptions = true)}
					oninput={() => (showLeagueOptions = true)}
					onkeydown={(event) => void onLeagueInputKeyDown(event)}
					onblur={() => setTimeout(() => (showLeagueOptions = false), 120)}
					onchange={() => void onLeagueInputChange()}
					disabled={loadingOptions}
				/>
				{#if showLeagueOptions && filteredLeagueOptions().length > 0}
					<div class="search-menu">
						{#each filteredLeagueOptions() as option}
							<button
								type="button"
								class="search-item"
								onmousedown={(event) => {
									event.preventDefault();
									void selectLeagueOption(option);
								}}
							>
								{option}
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</label>

		<label>
			<span class="field-label-row">
				<span>Base Currency</span>
				<button
					type="button"
					class="bookmark-toggle"
					onclick={() => togglePairBookmark()}
					aria-pressed={isPairBookmarked(baseCurrencyKey, quoteCurrencyKey)}
					title={
						isPairBookmarked(baseCurrencyKey, quoteCurrencyKey)
							? 'Remove pair bookmark'
							: 'Bookmark base/quote pair'
					}
				>
					{isPairBookmarked(baseCurrencyKey, quoteCurrencyKey) ? '★' : '☆'}
				</button>
			</span>
			<div class="search-combobox">
				<input
					type="search"
					bind:value={baseCurrencyInput}
					onfocus={() => (showBaseOptions = true)}
					oninput={() => (showBaseOptions = true)}
					onkeydown={(event) => onBaseCurrencyInputKeyDown(event)}
					onblur={() => setTimeout(() => (showBaseOptions = false), 120)}
					onchange={() => onBaseCurrencyInputChange()}
					disabled={loadingOptions || baseCurrencyOptions.length === 0}
				/>
				{#if showBaseOptions && filteredBaseCurrencyOptions().length > 0}
					<div class="search-menu">
						{#each filteredBaseCurrencyOptions() as option}
							<button
								type="button"
								class="search-item"
								onmousedown={(event) => {
									event.preventDefault();
										selectBaseCurrencyOption(option.option);
								}}
							>
									<span>{option.option.label}</span>
									<span class="search-item-key">
										{option.option.key}
										{#if option.reverseQuoteLabel}
											 · reverse match: {option.reverseQuoteLabel}
										{/if}
									</span>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</label>

		<label>
			<span class="field-label-row">
				<span>Quote Currency</span>
				<button
					type="button"
					class="bookmark-toggle"
					onclick={() => togglePairBookmark()}
					aria-pressed={isPairBookmarked(baseCurrencyKey, quoteCurrencyKey)}
					title={
						isPairBookmarked(baseCurrencyKey, quoteCurrencyKey)
							? 'Remove pair bookmark'
							: 'Bookmark base/quote pair'
					}
				>
					{isPairBookmarked(baseCurrencyKey, quoteCurrencyKey) ? '★' : '☆'}
				</button>
			</span>
			<div class="search-combobox">
				<input
					type="search"
					bind:value={quoteCurrencyInput}
					onfocus={() => (showQuoteOptions = true)}
					oninput={() => (showQuoteOptions = true)}
					onkeydown={(event) => onQuoteCurrencyInputKeyDown(event)}
					onblur={() => setTimeout(() => (showQuoteOptions = false), 120)}
					onchange={() => onQuoteCurrencyInputChange()}
					disabled={
						loadingOptions ||
						(quoteCurrencyOptions.length === 0 &&
							getReverseQuoteOptions(baseCurrencyKey).length === 0)
					}
				/>
				{#if showQuoteOptions && filteredQuoteCurrencyOptions().length > 0}
					<div class="search-menu">
						{#each filteredQuoteCurrencyOptions() as option}
							<button
								type="button"
								class="search-item"
								onmousedown={(event) => {
									event.preventDefault();
									selectQuoteCurrencyOption(option);
								}}
							>
								<span>{option.option.label}</span>
								<span class="search-item-key">
									{option.option.key}
									{#if option.reverseMatch}
										 · reverse pair
									{/if}
								</span>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</label>

		<label>
			Timezone
			<select bind:value={selectedTimeZone} onchange={() => onTimeZoneChange()}>
				{#each TIMEZONE_OPTIONS as zone}
					<option value={zone}>{zone}</option>
				{/each}
			</select>
		</label>

		<label>
			Chart Style
			<select bind:value={chartMode} onchange={() => onChartModeChange()}>
				<option value="midpoint-range">Midpoint + Range</option>
				<option value="synthetic-candles">Synthetic Candles</option>
				<option value="raw-range-candles">Raw High/Low Candles</option>
			</select>
		</label>

				<button disabled={loading} type="submit" class="primary-action">
					{loading ? 'Loading...' : 'Refresh chart'}
				</button>
			</form>

			{#if pairBookmarks.length > 0}
				<div class="bookmark-panel">
					<div class="bookmark-group">
						<span class="toolbar-label">Bookmarked Pairs</span>
						<div class="bookmark-chip-row">
							{#if getBookmarkedPairsForCurrentLeague().length === 0}
								<span class="bookmark-empty">No bookmarked pairs in this league</span>
							{/if}
							{#each getBookmarkedPairsForCurrentLeague() as pair}
								<button
									type="button"
									class="bookmark-chip"
									onclick={() => void selectBookmarkedPair(pair)}
								>
									{pair.base.label} / {pair.quote.label}
								</button>
							{/each}
						</div>
					</div>
				</div>
			{/if}

			<div class="viz-options">
				<label class="checkbox-label">
					<input type="checkbox" bind:checked={forcePairReverse} onchange={() => refreshVisualization()} />
					Reverse base/quote
				</label>
				<label class="checkbox-label">
					<input type="checkbox" bind:checked={autoReverseIfQuoteLower} onchange={() => refreshVisualization()} />
					Auto reverse
				</label>
				{#if autoPairReversed}
					<span class="viz-note">Auto reverse active</span>
				{/if}
			</div>

			<section class="indicator-toolbar">
				<div class="indicator-toolbar-main indicator-toolbar-group">
					<span class="toolbar-label">Indicators</span>
					<div class="toolbar-fields indicator-fields">
						<select class="indicator-select" bind:value={pendingIndicatorType}>
							{#each INDICATOR_TYPES as item}
								<option value={item.value}>{item.label}</option>
							{/each}
						</select>
						<select class="indicator-select indicator-placement" bind:value={pendingIndicatorPlacement}>
							<option value="overlay">Overlay</option>
							<option value="pane">Pane</option>
						</select>
						<button type="button" class="indicator-add-button" onclick={() => addIndicator()}>+ Add</button>
					</div>
				</div>

				<div class="indicator-toolbar-main draw-toolbar-group">
					<span class="toolbar-label">Draw</span>
					<div class="toolbar-fields draw-fields">
						<select
							class="indicator-select draw-tool-select"
							value={activeDrawingTool}
							onchange={(event) => setDrawingTool((event.currentTarget as HTMLSelectElement).value)}
						>
							<option value="">None</option>
							{#each drawingToolOptions as tool}
								<option value={tool.type}>{tool.name}</option>
							{/each}
						</select>
						<button type="button" class="indicator-add-button" onclick={() => clearDrawings()}>Clear</button>
						<button type="button" class="indicator-add-button" onclick={() => exportDrawings()}>Export</button>
						<button type="button" class="indicator-add-button" onclick={() => openImportDrawings()}>Import</button>
						<button type="button" class="indicator-add-button" onclick={() => stopDrawingTool()}>Done</button>
					</div>
					<p class="draw-help">
						Active: <strong>{getActiveDrawingToolLabel()}</strong>.
						{#if activeDrawingTool}
							 Place {getRequiredAnchorCount()} point{getRequiredAnchorCount() === 1 ? '' : 's'} on chart.
							 {#if pendingDrawingAnchors.length > 0}
								{pendingDrawingAnchors.length}/{getRequiredAnchorCount()} placed.
							 {/if}
						{/if}
						 Draw mode auto-exits after shape placement. Press Escape or Done to exit manually.
					</p>
				</div>

				{#if indicatorConfigs.length > 0}
					<div class="indicator-chip-row">
				{#each indicatorConfigs as indicator}
					<div class="indicator-chip">
						<details>
							<summary>
								<span>{indicatorDisplayName(indicator.type)}</span>
								<span class="chip-meta">{indicator.placement === 'overlay' ? 'O' : 'P'}</span>
							</summary>
							<div class="indicator-settings-grid">
								<label>
									Type
									<select
										value={indicator.type}
										onchange={(event) =>
											updateIndicator(indicator.id, {
												type: (event.currentTarget as HTMLSelectElement).value as IndicatorType
											})}
									>
										{#each INDICATOR_TYPES as item}
											<option value={item.value}>{item.label}</option>
										{/each}
									</select>
								</label>

								<label>
									Placement
									<select
										value={indicator.placement}
										onchange={(event) =>
											updateIndicator(indicator.id, {
												placement: (event.currentTarget as HTMLSelectElement).value as IndicatorPlacement
											})}
									>
										<option value="overlay">Overlay</option>
										<option value="pane">Pane</option>
									</select>
								</label>

								<label>
									Source
									<select
										value={indicator.source}
										onchange={(event) =>
											updateIndicator(indicator.id, {
												source: (event.currentTarget as HTMLSelectElement).value as IndicatorSource
											})}
									>
										{#each INDICATOR_SOURCES as item}
											<option value={item.value}>{item.label}</option>
										{/each}
									</select>
								</label>

								{#if indicatorNeedsComparison(indicator.type)}
									<label>
										Compare
										<select
											value={indicator.compareSource}
											onchange={(event) =>
												updateIndicator(indicator.id, {
													compareSource: (event.currentTarget as HTMLSelectElement).value as IndicatorSource
												})}
										>
											{#each INDICATOR_SOURCES as item}
												<option value={item.value}>{item.label}</option>
											{/each}
										</select>
									</label>
								{/if}

								{#if indicatorNeedsLength(indicator.type)}
									<label>
										Length
										<input
											type="number"
											min="1"
											max="500"
											value={indicator.length}
											onchange={(event) =>
												updateIndicator(indicator.id, {
													length: Math.max(1, Math.floor(Number((event.currentTarget as HTMLInputElement).value) || 1))
												})}
										/>
									</label>
								{/if}
							</div>
						</details>
						<button type="button" class="chip-remove" onclick={() => removeIndicator(indicator.id)}>x</button>
					</div>
				{/each}
					</div>
				{/if}
			</section>

			{#if optionError}
				<p class="error panel-error">{optionError}</p>
			{/if}
		</aside>

		<section class="chart-zone" class:draw-mode-active={Boolean(activeDrawingTool)}>
			<div class="chart chart-main" bind:this={priceChartContainer}></div>
			{#if error}
				<p class="error chart-error">{error}</p>
			{/if}
		</section>
	</div>

	{#if showDrawingDataModal}
		<div
			class="drawing-modal-backdrop"
			role="button"
			tabindex="0"
			onclick={(event) => {
				if (event.currentTarget === event.target) closeDrawingModal();
			}}
			onkeydown={(event) => {
				if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					closeDrawingModal();
				}
			}}
		>
			<div class="drawing-modal">
				<div class="drawing-modal-header">
					<h2>{drawingModalMode === 'export' ? 'Export Drawings' : 'Import Drawings'}</h2>
					<button type="button" class="drawing-modal-close" onclick={() => closeDrawingModal()}>x</button>
				</div>
				<textarea
					class="drawing-json"
					bind:value={drawingDataText}
					placeholder="Drawing JSON"
					spellcheck="false"
				></textarea>
				<div class="drawing-modal-actions">
					{#if drawingModalMode === 'import'}
						<button type="button" class="indicator-add-button" onclick={() => importDrawings()}>
							Import
						</button>
					{/if}
					<button type="button" class="indicator-add-button" onclick={() => closeDrawingModal()}>
						Done
					</button>
				</div>
			</div>
		</div>
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: 'IBM Plex Sans', 'Segoe UI', sans-serif;
		background: radial-gradient(circle at 12% 8%, #10203f 0%, #050b18 48%, #02050d 100%);
		color: #e2e8f0;
		overflow: hidden;
	}

	.page {
		width: 100%;
		height: 100vh;
		padding: 0.6rem;
		display: flex;
		min-height: 0;
		box-sizing: border-box;
	}

	.app-shell {
		width: 100%;
		height: 100%;
		display: grid;
		grid-template-columns: minmax(280px, 320px) minmax(0, 1fr);
		gap: 0.6rem;
		min-height: 0;
	}

	.control-panel {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		min-height: 0;
		overflow-y: auto;
		padding: 0.65rem;
		border-radius: 0.72rem;
		border: 1px solid #21304e;
		background: linear-gradient(165deg, rgba(10, 20, 38, 0.96), rgba(7, 15, 30, 0.95));
	}

	.panel-header h1 {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.02em;
	}

	.panel-header p {
		margin: 0.2rem 0 0;
		font-size: 0.74rem;
		line-height: 1.35;
		color: #89a7d2;
	}

	.controls {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.45rem;
		align-items: end;
	}

	.viz-options {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.35rem;
		padding: 0.4rem 0.45rem;
		border: 1px solid #2b3d61;
		border-radius: 0.5rem;
		background: rgba(11, 18, 33, 0.72);
	}

	.checkbox-label {
		display: inline-flex;
		flex-direction: row;
		align-items: center;
		gap: 0.34rem;
		font-size: 0.75rem;
		color: #bad4ff;
	}

	.checkbox-label input {
		width: 0.95rem;
		height: 0.95rem;
	}

	.viz-note {
		font-size: 0.72rem;
		color: #8ed8ff;
		padding: 0.14rem 0.42rem;
		border: 1px solid #355175;
		border-radius: 999px;
		background: rgba(8, 22, 42, 0.75);
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 0.24rem;
		font-size: 0.72rem;
		letter-spacing: 0.025em;
		text-transform: uppercase;
		color: #9eb6dc;
		position: relative;
	}

	.field-label-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
	}

	.bookmark-toggle {
		padding: 0.08rem 0.38rem;
		font-size: 0.86rem;
		line-height: 1;
		border-radius: 0.28rem;
		background: #1d4ed8;
		border: 1px solid #3b82f6;
	}

	.search-combobox {
		position: relative;
	}

	.search-menu {
		position: absolute;
		top: calc(100% + 0.28rem);
		left: 0;
		right: 0;
		max-height: 13rem;
		overflow-y: auto;
		overflow-x: hidden;
		z-index: 50;
		background: #0b1220;
		border: 1px solid #334155;
		border-radius: 0.46rem;
		padding: 0.25rem;
		box-shadow: 0 8px 18px rgba(2, 6, 23, 0.55);
	}

	.search-item {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
		text-align: left;
		padding: 0.42rem 0.48rem;
		border: none;
		border-radius: 0.4rem;
		background: transparent;
		color: #e2e8f0;
		font-size: 0.77rem;
		cursor: pointer;
	}

	.search-item:hover {
		background: #172036;
	}

	.search-item-key {
		color: #94a3b8;
		font-size: 0.68rem;
		white-space: nowrap;
		max-width: 40%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	input,
	select {
		display: block;
		width: 100%;
		box-sizing: border-box;
		background: #0f172a;
		color: #e2e8f0;
		border: 1px solid #334155;
		border-radius: 0.42rem;
		padding: 0.44rem 0.52rem;
		font-size: 0.82rem;
	}

	button {
		background: #0369a1;
		color: white;
		border: none;
		border-radius: 0.42rem;
		padding: 0.45rem 0.58rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.primary-action {
		margin-top: 0.15rem;
	}

	.bookmark-panel {
		display: flex;
		flex-direction: column;
		gap: 0.36rem;
		padding: 0.42rem;
		border: 1px solid #2f436a;
		border-radius: 0.5rem;
		background: rgba(11, 18, 32, 0.75);
	}

	.bookmark-group {
		display: flex;
		flex-direction: column;
		gap: 0.22rem;
	}

	.bookmark-chip-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.28rem;
	}

	.bookmark-chip {
		padding: 0.2rem 0.44rem;
		font-size: 0.71rem;
		line-height: 1.2;
		border-radius: 999px;
		background: #1e3a8a;
		border: 1px solid #3b82f6;
	}

	.bookmark-empty {
		font-size: 0.68rem;
		color: #7f9abf;
	}

	button[disabled] {
		opacity: 0.7;
		cursor: progress;
	}

	.indicator-toolbar {
		display: flex;
		flex-direction: column;
		gap: 0.42rem;
		min-height: 0;
	}

	.indicator-toolbar-main {
		display: flex;
		align-items: stretch;
		flex-direction: column;
		gap: 0.32rem;
		padding: 0.42rem;
		border: 1px solid #2f436a;
		border-radius: 0.5rem;
		background: rgba(11, 18, 32, 0.82);
	}

	.indicator-toolbar-group {
		border-color: #2e4b6f;
	}

	.draw-toolbar-group {
		border-color: #3e3e68;
		background: rgba(20, 16, 34, 0.76);
	}

	.toolbar-label {
		font-size: 0.67rem;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		color: #84a9d8;
		padding: 0.05rem 0.1rem;
	}

	.toolbar-fields {
		display: grid;
		gap: 0.34rem;
		width: 100%;
		min-width: 0;
	}

	.indicator-fields {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	}

	.draw-fields {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.indicator-select {
		padding: 0.3rem 0.42rem;
		font-size: 0.76rem;
		border-radius: 0.34rem;
		min-width: 0;
		width: 100%;
		max-width: 100%;
		flex: initial;
	}

	.draw-tool-select {
		grid-column: 1 / -1;
	}

	.indicator-placement {
		max-width: 100%;
	}

	.indicator-add-button {
		margin-left: 0;
		padding: 0.3rem 0.52rem;
		font-size: 0.75rem;
		border-radius: 0.34rem;
		background: #0ea5e9;
	}

	.indicator-fields .indicator-add-button {
		grid-column: 1 / -1;
	}

	.draw-help {
		margin: 0.12rem 0 0;
		font-size: 0.7rem;
		line-height: 1.35;
		color: #93b4dd;
	}

	.draw-help strong {
		color: #dbeafe;
	}

	.drawing-json {
		width: 100%;
		min-height: 14rem;
		max-height: 52vh;
		resize: vertical;
		border: 1px solid #334155;
		border-radius: 0.5rem;
		background: #0a1020;
		color: #dbeafe;
		padding: 0.5rem 0.6rem;
		font-size: 0.78rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono',
			'Courier New', monospace;
	}

	.drawing-modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgba(2, 6, 23, 0.7);
	}

	.drawing-modal {
		width: min(760px, 95vw);
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.85rem;
		border-radius: 0.7rem;
		border: 1px solid #334155;
		background: #0b1220;
		box-shadow: 0 22px 55px rgba(2, 6, 23, 0.55);
	}

	.drawing-modal-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.drawing-modal-header h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: #dbeafe;
	}

	.drawing-modal-close {
		padding: 0.24rem 0.55rem;
		font-size: 0.85rem;
		line-height: 1;
		border-radius: 0.36rem;
		background: #1e293b;
	}

	.drawing-modal-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.45rem;
	}

	.indicator-chip-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		max-height: 28vh;
		overflow-y: auto;
		padding-right: 0.1rem;
	}

	.indicator-chip {
		display: flex;
		align-items: flex-start;
		gap: 0.32rem;
		padding: 0.2rem;
		background: rgba(10, 18, 33, 0.9);
		border: 1px solid #2f456d;
		border-radius: 0.5rem;
		width: 100%;
	}

	.indicator-chip details {
		min-width: 0;
		width: 100%;
	}

	.indicator-chip summary {
		list-style: none;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		cursor: pointer;
		font-size: 0.84rem;
		line-height: 1.2;
		color: #dbeafe;
		padding: 0.22rem 0.34rem;
		border-radius: 0.36rem;
	}

	.indicator-chip summary::-webkit-details-marker {
		display: none;
	}

	.indicator-chip summary:hover {
		background: #111f38;
	}

	.chip-meta {
		font-size: 0.73rem;
		padding: 0.05rem 0.32rem;
		border-radius: 999px;
		border: 1px solid #475569;
		color: #93c5fd;
	}

	.indicator-settings-grid {
		margin-top: 0.38rem;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.42rem;
		padding: 0.38rem;
		border-top: 1px solid #1f2937;
	}

	.indicator-settings-grid label {
		font-size: 0.75rem;
		gap: 0.2rem;
	}

	.indicator-settings-grid input,
	.indicator-settings-grid select {
		padding: 0.33rem 0.42rem;
		font-size: 0.8rem;
		border-radius: 0.34rem;
	}

	.chip-remove {
		padding: 0.22rem 0.44rem;
		border-radius: 0.34rem;
		font-size: 0.8rem;
		line-height: 1;
		background: #7f1d1d;
	}

	.panel-error {
		margin: 0.12rem 0 0;
		font-size: 0.75rem;
	}

	.chart-zone {
		position: relative;
		min-height: 0;
		display: flex;
	}

	.chart-zone.draw-mode-active {
		cursor: crosshair;
	}

	.chart {
		width: 100%;
		height: 100%;
		min-height: 0;
		border: 1px solid #263b5f;
		border-radius: 0.72rem;
		background: rgba(3, 8, 20, 0.86);
		overflow: hidden;
		box-shadow: inset 0 0 0 1px rgba(70, 96, 136, 0.16);
	}

	.chart-main {
		height: 100%;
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

	@media (max-width: 1080px) {
		:global(body) {
			overflow: auto;
		}

		.page {
			height: auto;
			min-height: 100vh;
		}

		.app-shell {
			grid-template-columns: 1fr;
			grid-template-rows: auto minmax(62vh, 1fr);
		}

		.control-panel {
			max-height: 42vh;
		}

		.indicator-chip-row {
			max-height: 16vh;
		}
	}

	@media (max-width: 720px) {
		.controls {
			grid-template-columns: 1fr;
		}

		.indicator-fields {
			grid-template-columns: 1fr;
		}

		.draw-fields {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.indicator-select,
		.indicator-placement,
		.indicator-add-button {
			width: 100%;
			max-width: none;
		}
	}

	@media (max-width: 560px) {
		.draw-fields {
			grid-template-columns: 1fr;
		}

		.drawing-json {
			min-height: 11rem;
		}

		.drawing-modal {
			width: 100%;
			max-width: none;
		}

		.indicator-settings-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
