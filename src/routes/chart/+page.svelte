<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { isStandardLeague } from '#lib/common/leagueNames.ts';
	import { isPermanentLeague } from '#lib/common/leagueSummaries.ts';
	import ComparisonLeague from '#lib/chart/ComparisonLeague.svelte';
	import { comparisonLookaheadSeconds, dayOffset } from '#lib/chart/comparisonRange.ts';
	import { marketOptionsCacheKey, readMarketOptionsCache, readMarketOptionsMemory, writeMarketOptionsCache } from '#lib/chart/marketOptionsCache.ts';
	import { getPairHistory } from '#lib/chart/market.remote.ts';
	import { trackPageView } from '#lib/analytics/siteViews.ts';
	import { browserAnalyticsOptedOut, randomHex } from '#lib/analytics/preferences.ts';
	import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
	import { onMount, type Snippet } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { preferredMarketQuote } from '#lib/common/marketQuote.ts';
	import { readSavedOverview } from '#lib/overviewScroll.ts';
	import ChartMarkets from '#lib/chart/ChartMarkets.svelte';
	import ChartControls from '#lib/chart/ChartControls.svelte';
	import DrawingDataModal from '#lib/chart/DrawingDataModal.svelte';
	import PriceChart from '#lib/chart/PriceChart.svelte';
	import { buildChartSeries, getRepresentativeRate } from '#lib/chart/candles.ts';
	import { createTimeZoneOptions } from '#lib/chart/constants.ts';
	import { syncPairSelectionState } from '#lib/chart/pairs.ts';
	import {
		emptyChartLayout, isPairBookmarked, loadChartLayout, loadPairDrawings, readPairBookmarks,
		saveChartLayout, savePairDrawings, togglePairBookmarkList, writePairBookmarks, type ChartLayout
	} from '#lib/chart/persistence.ts';
	import {
		changeTechnicalType, configureMarket, configureTechnical, indicatorKey, indicatorLabel,
		type ChartIndicator, type SettingValue
	} from '#lib/chart/indicatorSettings.ts';
	import IndicatorSettings from '#lib/chart/IndicatorSettings.svelte';
	import Sheet from '#lib/Sheet.svelte';
	import { defaultBarSizeHours, rangeHours, type RangeValue } from '#lib/chart/ranges.ts';
	import { parseRealm, type Realm } from '#lib/common/realm.ts';
	import { MAX_SERIES_SPAN_SECONDS } from '#lib/common/seriesLimits.ts';
	import { AUTO_LOAD_MARGIN_SECONDS, MIN_AUTO_LOAD_CHUNK_SECONDS, SeriesLoader } from '#lib/chart/seriesLoad.ts';
	import type {
		ChartMode,
		IndicatorType,
		LeagueOption,
		MarketIndicatorType,
		MarketOptions,
		MarketPairOption,
		PairHistory,
		PairBookmark
	} from '#lib/chart/types.ts';

	let chartView: PriceChart | undefined = $state();
	const loader = new SeriesLoader();
	type ChartSelection = {
		base: string;
		quote: string;
		realm: Realm;
		league: string;
		loaded: boolean;
		retryKey?: string;
	};
	let selection: ChartSelection | undefined;

	let realm = $state<Realm>('pc');
	let league = $state('');
	let marketFile = $state('Metadata_Items_Currency_CurrencyRerollRare-Metadata_Items_Currency_CurrencyModValues');
	let range = $state<RangeValue>('1w');
	let leagueLatest = $state<number | null>(null);
	let loading = $state(true);
	let loadingOptions = $state(false);
	let error = $state('');
	let optionError = $state('');
	let leagueOptions = $state<LeagueOption[]>([]);
	let marketPairs = $state<MarketPairOption[]>([]);
	let baseCurrencyKey = $state('Metadata_Items_Currency_CurrencyRerollRare');
	let quoteCurrencyKey = $state('Metadata_Items_Currency_CurrencyModValues');
	const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	let selectedTimeZone = $state(browserTimeZone);
	let urlSyncEnabled = false;
	let reversalOverride = $state<boolean | null>(null);
	let displayedRate = $state<number | null>(null);
	let displayedReversed = $state(false);
	let autoReverseIfQuoteLower = $state(true);
	let chartLayout = $state.raw<ChartLayout>(emptyChartLayout());
	let settingsIndicatorKey = $state<string | null>(null);
	const settingsIndicator = $derived(
		[...chartLayout.technical, ...chartLayout.market].find((indicator) => indicatorKey(indicator) === settingsIndicatorKey)
	);
	let drawingDataText = $state('');
	let drawingImportError = $state('');
	let drawingToolsOpen = $state(false);
	let showDrawingDataModal = $state(false);
	let drawingModalMode = $state<'import' | 'export'>('export');
	let chartMode = $state<ChartMode>('raw-range-candles');
	let barSizeHours = $state(1);
	let pairBookmarks = $state<PairBookmark[]>([]);

	const MARKET_PANEL_KEY = 'poe-charts.chart-market-panel';
	let overviewOrigin = $state.raw<ReturnType<typeof readSavedOverview>>(null);
	let mobile = $state(false);
	let desktopMarketsOpen = $state(false);
	let mobileMarketsOpen = $state(false);
	const marketsOpen = $derived(mobile ? mobileMarketsOpen : desktopMarketsOpen);
	const defaultMarketsHref = $derived(`/?${new URLSearchParams({ realm, league })}`);
	const marketsHref = $derived(
		overviewOrigin?.input?.realm === realm && overviewOrigin.input.league === league
			? overviewOrigin.href : defaultMarketsHref
	);
	const chartHref = $derived(page.url.pathname + page.url.search);
	const setMarketsOpen = (open: boolean) => {
		if (mobile) mobileMarketsOpen = open;
		else {
			desktopMarketsOpen = open;
			try { localStorage.setItem(MARKET_PANEL_KEY, String(open)); } catch { /* Storage is optional. */ }
		}
	};
	const closeMarkets = () => {
		setMarketsOpen(false);
		if (!mobile) document.getElementById('chart-markets-toggle')?.focus();
	};

	afterNavigate((navigation) => {
		if (!navigation.shallow && navigation.from?.url.pathname === '/') overviewOrigin = readSavedOverview();
	});

	let histories = $state.raw<PairHistory[] | null>(null);
	let historyError = $state('');
	let comparisons = $state<string[]>([]);
	const hues = new Map<string, number>();
	const colorFor = (name: string) => {
		if (!hues.has(name)) hues.set(name, (275 + hues.size * 137.508) % 360);
		return hues.get(name)!;
	};
	const loadingComparisons = new Set<string>();
	const comparisonForwardStops = new SvelteMap<string, { end: number; latest: number }>();
	let comparisonWindow = $state.raw<[number, number] | null>(null);
	const mainHistory = $derived(histories?.find(h => h.league === league));
	const comparisonCandidates = $derived(isStandardLeague(league) ? [] :
		(histories ?? []).filter(h => h.league !== league && !isPermanentLeague(h.league)).map(h => h.league));
	const selectedPair = $derived(marketPairs.find(pair => pair.value === marketFile));

	const comparisonOptions = $derived(comparisonCandidates.filter(name => !comparisons.includes(name)));
	const comparisonHint = $derived.by(() => {
		if (isStandardLeague(league)) return 'Choose a non-standard league for comparisons.';
		if (loadingOptions) return 'Loading league options…';
		if (!selectedPair) return 'Select a currency pair to compare leagues.';
		if (historyError) return historyError;
		if (!histories) return 'Loading leagues with data for this pair…';
		if (comparisonOptions.length) return '';
		return comparisonCandidates.length ? 'All available leagues have been added.' : 'No other temporary league has data for this pair.';
	});

	const comparisonStop = (history: PairHistory) => {
		const stop = comparisonForwardStops.get(history.league);
		return stop && history.last <= stop.latest ? stop : undefined;
	};

	const windowForComparison = (history: PairHistory): [number, number] | null => {
		const stop = comparisonStop(history);
		if (!comparisonWindow || !stop || comparisonWindow[1] <= stop.end) return comparisonWindow;
		return [comparisonWindow[0], stop.end];
	};

	const changeComparisons = (names: string[]) => {
		comparisons = [...new Set(names)].filter(name => comparisonCandidates.includes(name));
		syncSelectionToUrl();
	};

	const loadHistories = async (version: number) => {
		const pair = selectedPair;
		if (!pair) return;
		try {
			const query = getPairHistory({ realm, base: pair.base.path, quote: pair.quote.path });
			if (query.ready || query.error) await query.refresh();
			const rows = await query;
			if (version !== loader.requestVersion) return;
			histories = rows;
			historyError = '';
			changeComparisons(comparisons);
		} catch {
			if (version === loader.requestVersion) historyError = 'Could not load comparison leagues.';
		}
	};

	const TIMEZONE_OPTIONS = createTimeZoneOptions(browserTimeZone);

	let activeBaseCurrency = '';
	let activeQuoteCurrency = '';
	let activeLeague = '';
	let loadedPairBaseCurrency = '';
	let loadedPairQuoteCurrency = '';
	let loadedPairRealm: Realm | '' = '';
	let loadedPairLeague = '';
	let pairContextReady = false;
	let loadedStart: number | null = null;
	let loadedEnd: number | null = null;
	let mainForwardStop: { latest: number | null } | undefined;
	let mainForwardRequest: number | undefined;

	const persistPairBookmarks = () => {
		if (typeof window === 'undefined') return;
		writePairBookmarks(window.localStorage, pairBookmarks);
	};

	const togglePairBookmark = () => {
		if (!baseCurrencyKey || !quoteCurrencyKey) return;
		pairBookmarks = togglePairBookmarkList(pairBookmarks, baseCurrencyKey, quoteCurrencyKey);
		persistPairBookmarks();
	};

	const getPersistedPairContext = () => {
		const persistedRealm = loadedPairRealm || realm;
		const persistedBase = loadedPairBaseCurrency || activeBaseCurrency || baseCurrencyKey;
		const persistedQuote = loadedPairQuoteCurrency || activeQuoteCurrency || quoteCurrencyKey;
		const persistedLeague = loadedPairLeague || activeLeague || league;
		return { persistedRealm, persistedBase, persistedQuote, persistedLeague };
	};

	const persistDrawings = (raw: string) => {
		if (typeof window === 'undefined' || !pairContextReady) return;
		const { persistedRealm, persistedBase, persistedQuote, persistedLeague } = getPersistedPairContext();
		if (!persistedBase || !persistedQuote || !persistedLeague) return;
		savePairDrawings(window.localStorage, persistedRealm, persistedLeague, persistedBase, persistedQuote, raw);
	};

	beforeNavigate((navigation) => {
		if (navigation.shallow || navigation.to?.url.pathname === '/chart') return;
		const raw = chartView?.exportDrawingsJson();
		if (raw != null) persistDrawings(raw);
	});

	const restoreDrawingsForSelectedPair = () => {
		if (typeof window === 'undefined') return;
		if (!baseCurrencyKey || !quoteCurrencyKey || !league) return;
		const drawings = loadPairDrawings(window.localStorage, realm, league, baseCurrencyKey, quoteCurrencyKey);
		chartView?.replaceDrawings(drawings);
	};

	const exportDrawings = () => {
		const raw = chartView?.exportDrawingsJson();
		if (raw == null) return;
		try {
			drawingDataText = JSON.stringify(JSON.parse(raw), null, 2);
		} catch {
			drawingDataText = raw;
		}
		drawingImportError = '';
		drawingModalMode = 'export';
		showDrawingDataModal = true;
	};

	const openImportDrawings = () => {
		drawingImportError = '';
		drawingDataText = '';
		drawingModalMode = 'import';
		showDrawingDataModal = true;
	};

	const importDrawings = () => {
		if (!chartView || !drawingDataText.trim()) return;
		try {
			const drawings: unknown = JSON.parse(drawingDataText);
			if (!Array.isArray(drawings)) throw new Error('Drawing JSON must contain an array of drawings.');
			chartView.importDrawingsJson(drawingDataText);
			const raw = chartView.exportDrawingsJson();
			if (raw != null) persistDrawings(raw);
			showDrawingDataModal = false;
		} catch (err) {
			drawingImportError = err instanceof Error ? err.message : 'Could not import drawings';
		}
	};

	const hydrateSelectionFromUrl = () => {
		if (typeof window === 'undefined') return;
		const url = new URL(window.location.href);
		realm = parseRealm(url.searchParams.get('realm'));
		comparisons = [...new Set(url.searchParams.getAll('compare'))];
		const leagueParam = url.searchParams.get('league');
		const baseParam = url.searchParams.get('base');
		const quoteParam = url.searchParams.get('quote');

		if (leagueParam && leagueParam.length > 0) {
			league = leagueParam;
		}

		if (baseParam && baseParam.length > 0 && quoteParam && quoteParam.length > 0) {
			baseCurrencyKey = baseParam;
			quoteCurrencyKey = quoteParam;
			marketFile = `${baseParam}-${quoteParam}`;
		} else {
			if (baseParam && baseParam.length > 0) baseCurrencyKey = baseParam;
			if (quoteParam && quoteParam.length > 0) quoteCurrencyKey = quoteParam;
		}
	};

	const syncSelectionToUrl = () => {
		if (typeof window === 'undefined' || !urlSyncEnabled) return;
		const url = new URL(window.location.href);
		url.searchParams.delete('compare');
		for (const name of comparisons) url.searchParams.append('compare', name);
		url.searchParams.set('realm', realm);
		url.searchParams.set('league', league);
		url.searchParams.set('base', baseCurrencyKey);
		url.searchParams.set('quote', quoteCurrencyKey);
		if (url.href !== window.location.href) void goto(url, { shallow: true, replace: true, state: page.state });
	};

	const syncPairSelection = () => {
		const next = syncPairSelectionState({ marketPairs, baseCurrencyKey, quoteCurrencyKey });
		baseCurrencyKey = next.baseCurrencyKey;
		quoteCurrencyKey = next.quoteCurrencyKey;
		marketFile = next.marketFile;
		syncSelectionToUrl();
	};

	const rebuildSeriesFromLoadedEntries = (fitContent = false, preservePriceRange = true) => {
		if (!activeBaseCurrency || !activeQuoteCurrency) return;

		const allEntries = Array.from(loader.entries.values()).sort((a, b) => a.timestamp - b.timestamp);
		if (allEntries.length === 0) {
			chartView?.render([], [], [], {
				fitContent,
				preservePriceRange,
				chartMode,
				barSizeHours
			});
			loadedStart = null;
			loadedEnd = null;
			return;
		}

		loadedStart = allEntries[0].timestamp;
		loadedEnd = allEntries[allEntries.length - 1].timestamp;

		const built = buildChartSeries({
			entries: allEntries,
			baseCurrency: activeBaseCurrency,
			quoteCurrency: activeQuoteCurrency,
			forcePairReverse: reversalOverride === true,
			autoReverseIfQuoteLower: reversalOverride === null && autoReverseIfQuoteLower,
			barSizeHours
		});
		displayedReversed = built.shouldReverse;
		const quoteIsBase = preferredMarketQuote(activeBaseCurrency, activeQuoteCurrency) === activeBaseCurrency;
		const referenceRate = getRepresentativeRate(
			allEntries,
			quoteIsBase ? activeQuoteCurrency : activeBaseCurrency,
			quoteIsBase ? activeBaseCurrency : activeQuoteCurrency
		);
		displayedRate = referenceRate != null && referenceRate > 0
			? (built.shouldReverse === quoteIsBase ? referenceRate : 1 / referenceRate)
			: null;

		chartView?.render(built.candles, built.volumes, built.stocks, {
			fitContent,
			preservePriceRange,
			title: built.shouldReverse ? selectedPair?.base.label : selectedPair?.quote.label,
			chartMode,
			barSizeHours
		});
	};

	const resetLoadedData = () => {
		histories = null;
		historyError = '';
		comparisonWindow = null;
		comparisonForwardStops.clear();
		mainForwardStop = undefined;
		mainForwardRequest = undefined;
		loader.resetEntries();
		displayedRate = null;
		displayedReversed = reversalOverride === true;
		loadedStart = null;
		loadedEnd = null;
		activeLeague = '';
		activeBaseCurrency = '';
		activeQuoteCurrency = '';
		chartView?.clear();
	};

	const fetchRange = async (
		start: number,
		end: number,
		options: { fitContent?: boolean; currentRequestVersion: number; initial?: boolean; forward?: boolean },
		currentSelection?: ChartSelection
	) => {
		let initialRetryKey: string | undefined;
		if (currentSelection && !currentSelection.loaded && page.data.serverAnalyticsEnabled && browserAnalyticsOptedOut()) {
			initialRetryKey = currentSelection.retryKey ??= randomHex(16);
		}

		const result = await loader.fetchRange(
			realm, league, marketFile, leagueLatest, start, end,
			{ ...options, initialRetryKey },
			{
				onError: (message) => {
					error = message;
				},
				onPublish: ({ baseItem, quoteItem, league: requestLeague, fitContent }) => {
					if (baseItem) activeBaseCurrency = baseItem;
					if (quoteItem) activeQuoteCurrency = quoteItem;
					activeLeague = requestLeague;
					rebuildSeriesFromLoadedEntries(fitContent);
				}
			}
		);

		if (
			result && (result !== 'empty' || !options.forward) &&
			range !== 'all' && options.currentRequestVersion === loader.requestVersion && (options.fitContent || loader.entries.size > 0)
		) {
			const from = comparisonWindow ? Math.min(comparisonWindow[0], start) : start;
			const mainEnd = Math.min(end, leagueLatest ?? end);
			const paddedEnd = mainEnd + comparisonLookaheadSeconds(range);
			const to = Math.max(comparisonWindow?.[1] ?? paddedEnd, paddedEnd);
			if (comparisonWindow?.[0] !== from || comparisonWindow?.[1] !== to) comparisonWindow = [from, to];
		}

		if (
			result && loader.entries.size > 0 && options.currentRequestVersion === loader.requestVersion &&
			currentSelection && currentSelection === selection && !currentSelection.loaded
		) {
			currentSelection.loaded = true;
			trackPageView(page.data.browserAnalyticsEnabled, { path: '/chart', ...currentSelection });
		}
		return result;
	};

	const loadData = async (initial: boolean, initialSelection?: ChartSelection) => {
		if (!marketFile) {
			error = 'No market file selected.';
			loading = false;
			return;
		}

		loading = true;
		error = '';

		const currentRequestVersion = loader.bump();
		resetLoadedData();
		chartView?.clearDrawings();

		try {
			const metadata = loadHistories(currentRequestVersion);
			const end = leagueLatest ?? Math.floor(Date.now() / 1000);
			const windowHours = rangeHours(range);
			if (windowHours == null) {
				await metadata;
				if (currentRequestVersion !== loader.requestVersion) return;
				const first = mainHistory?.first ?? 0;
				let chunkEnd = mainHistory?.last ?? end;
				let sawTicks = false;
				while (chunkEnd >= first) {
					const chunkStart = Math.max(first, chunkEnd - MAX_SERIES_SPAN_SECONDS);
					const before = loader.entries.size;
					const loaded = await fetchRange(chunkStart, chunkEnd, {
						fitContent: false,
						currentRequestVersion,
						initial
					}, initialSelection);
					if (currentRequestVersion !== loader.requestVersion) return;
					if (!loaded) return;
					if (!mainHistory && loader.entries.size === before) break;
					sawTicks ||= loader.entries.size > 0;
					if (chunkStart === 0) break;
					chunkEnd = chunkStart - 1;
				}
				if (currentRequestVersion !== loader.requestVersion) return;
				if (sawTicks) rebuildSeriesFromLoadedEntries(true);
				else {
					error =
						'No data returned for that pair/league in the selected time window. Try a different market or a longer range.';
				}
			} else {
				const start = end - windowHours * 3600;
				const loaded = await fetchRange(start, end, {
					fitContent: true,
					currentRequestVersion,
					initial
				}, initialSelection);

				if (currentRequestVersion !== loader.requestVersion) return;

				if (loaded && loader.entries.size === 0) {
					error =
						'No data returned for that pair/league in the selected time window. Try a different market or a longer range.';
				}
			}
		} finally {
			if (currentRequestVersion === loader.requestVersion) loading = false;
		}
	};

	const loadDataForSelectedPair = async (selectingPair = true) => {
		let initialSelection: ChartSelection | undefined;
		if (selectingPair && marketFile && (
			selection?.base !== baseCurrencyKey || selection.quote !== quoteCurrencyKey ||
			selection.realm !== realm || selection.league !== league
		)) {
			initialSelection = selection = { base: baseCurrencyKey, quote: quoteCurrencyKey, realm, league, loaded: false };
		}
		const hasLoadedPairContext = Boolean(loadedPairLeague && loadedPairBaseCurrency && loadedPairQuoteCurrency);
		if (hasLoadedPairContext) {
			const raw = chartView?.exportDrawingsJson();
			if (raw != null) persistDrawings(raw);
		}
		const initial = selectingPair && (
			loadedPairRealm !== realm || loadedPairLeague !== league ||
			loadedPairBaseCurrency !== baseCurrencyKey || loadedPairQuoteCurrency !== quoteCurrencyKey
		);
		pairContextReady = false;
		const load = loadData(initial, initialSelection);
		const version = loader.requestVersion;
		await load;
		if (version !== loader.requestVersion) return;
		loadedPairRealm = realm;
		loadedPairLeague = league;
		loadedPairBaseCurrency = baseCurrencyKey;
		loadedPairQuoteCurrency = quoteCurrencyKey;
		pairContextReady = true;
		restoreDrawingsForSelectedPair();
	};

	const selectPair = (pair: MarketPairOption) => {
		if (pair.value === marketFile) return;
		reversalOverride = null;
		baseCurrencyKey = pair.base.key;
		quoteCurrencyKey = pair.quote.key;
		syncPairSelection();
		void loadDataForSelectedPair();
	};

	const selectListedPair = (pair: MarketPairOption) => {
		selectPair(pair);
		if (mobile) setMarketsOpen(false);
	};

	const onRangeChange = (next: RangeValue) => {
		range = next;
		if (!marketFile) return;
		barSizeHours = defaultBarSizeHours(next);
		void loadDataForSelectedPair(false);
	};

	const onBarSizeChange = (hours: number) => {
		barSizeHours = hours;
		rebuildSeriesFromLoadedEntries(true, false);
	};

	const loadMoreComparisons = (visibleEnd: number, atRightEdge: boolean) => {
		if (!comparisonWindow || !mainHistory || range === 'all' || comparisons.length === 0 || loadingComparisons.size > 0) return;
		const [start, end] = comparisonWindow;
		const lookahead = comparisonLookaheadSeconds(range);
		if (!atRightEdge && visibleEnd < end - Math.min(AUTO_LOAD_MARGIN_SECONDS, lookahead / 4)) return;

		// The last plotted bar can be earlier than the loaded boundary when trading is sparse.
		const mainFirst = mainHistory.first;
		const last = (histories ?? []).reduce((latest, history) =>
			comparisons.includes(history.league) && !comparisonStop(history)
				? Math.max(latest, history.last + dayOffset(mainFirst, history.first))
				: latest, end);
		if (last > end) comparisonWindow = [start, Math.min(last, end + lookahead)];
	};

	const maybeLoadMoreForVisibleRange = async (visibleStart: number, visibleEnd: number, panningRight: boolean, atRightEdge: boolean) => {
		if (loading) return;
		if (panningRight) loadMoreComparisons(visibleEnd, atRightEdge);
		if (loadedStart == null || loadedEnd == null) return;

		const currentRequestVersion = loader.requestVersion;
		const chunkSeconds = Math.max((rangeHours(range) ?? 24 * 30) * 3600, MIN_AUTO_LOAD_CHUNK_SECONDS);

		if ((!mainHistory || loadedStart > mainHistory.first) && visibleStart <= loadedStart + AUTO_LOAD_MARGIN_SECONDS) {
			const extraEnd = loadedStart - 3600;
			const extraStart = extraEnd - chunkSeconds;
			if (extraStart <= extraEnd) {
				await fetchRange(extraStart, extraEnd, {
					fitContent: false,
					currentRequestVersion
				});
			}
		}

		const knownEnd = mainHistory?.last ?? leagueLatest;
		if (
			currentRequestVersion !== loader.requestVersion || loadedEnd == null ||
			mainForwardRequest === currentRequestVersion ||
			(mainForwardStop && (knownEnd ?? -Infinity) <= (mainForwardStop.latest ?? -Infinity)) ||
			(mainHistory && loadedEnd >= mainHistory.last) ||
			visibleEnd < loadedEnd - AUTO_LOAD_MARGIN_SECONDS
		) return;

		const extraStart = loadedEnd + 1;
		mainForwardRequest = currentRequestVersion;
		try {
			const result = await fetchRange(extraStart, extraStart + chunkSeconds, {
				currentRequestVersion,
				forward: true
			});
			if (result === 'empty' && currentRequestVersion === loader.requestVersion) {
				mainForwardStop = { latest: knownEnd };
			}
		} finally {
			if (mainForwardRequest === currentRequestVersion) mainForwardRequest = undefined;
		}
	};

	let optionsRequestVersion = 0;
	let optionsCacheKey = '';
	let seriesLoadKey = '';

	const selectionKey = () => `${realm}\0${league}\0${marketFile}`;

	const applyMarketOptions = (payload: MarketOptions) => {
		leagueOptions = payload.leagues;
		league = payload.league;
		leagueLatest = payload.latest;
		marketPairs = payload.marketPairs;
		syncPairSelection();
	};

	const marketOptionsPath = (requestedLeague?: string) =>
		requestedLeague
			? `/market-options/${encodeURIComponent(realm)}/${encodeURIComponent(requestedLeague)}`
			: `/market-options/${encodeURIComponent(realm)}`;

	const fetchMarketOptions = async (requestedLeague?: string): Promise<MarketOptions> => {
		const response = await fetch(marketOptionsPath(requestedLeague), { credentials: 'omit' });
		if (!response.ok) throw new Error('Failed to load market options.');
		return response.json() as Promise<MarketOptions>;
	};

	const storeMarketOptions = (payload: MarketOptions) => {
		const keys = new Set([optionsCacheKey, marketOptionsCacheKey(realm, payload.league)]);
		for (const key of keys) {
			if (key) void writeMarketOptionsCache(key, payload);
		}
	};

	const syncSeriesToSelection = () => {
		if (!league || !marketFile || (range === 'all' && !selectedPair)) return false;
		if (seriesLoadKey === selectionKey()) {
			void loadHistories(loader.requestVersion);
			return true;
		}
		seriesLoadKey = selectionKey();
		void loadDataForSelectedPair();
		return true;
	};

	const invalidateSeries = () => {
		seriesLoadKey = '';
		marketPairs = [];
		leagueOptions = [];
		loader.bump();
		resetLoadedData();
		loading = true;
	};

	const loadMarketSelection = async (requestedLeague?: string, emptyMessage?: string) => {
		const version = ++optionsRequestVersion;
		optionsCacheKey = marketOptionsCacheKey(realm, requestedLeague);
		optionError = '';

		if (!syncSeriesToSelection()) loading = true;

		const cachedMemory = readMarketOptionsMemory(optionsCacheKey);
		if (cachedMemory) {
			applyMarketOptions(cachedMemory);
			if (!syncSeriesToSelection()) loading = true;
		} else {
			loadingOptions = marketPairs.length === 0;
			const cached = await readMarketOptionsCache(optionsCacheKey);
			if (version !== optionsRequestVersion) return;
			if (cached) {
				applyMarketOptions(cached);
				if (!syncSeriesToSelection()) loading = true;
			}
		}

		loadingOptions = marketPairs.length === 0;
		try {
			const payload = await fetchMarketOptions(requestedLeague);
			if (version !== optionsRequestVersion) return;
			storeMarketOptions(payload);
			applyMarketOptions(payload);
			if (syncSeriesToSelection()) return;
			seriesLoadKey = '';
			loader.bump();
			if (emptyMessage) error = emptyMessage;
			loading = false;
		} catch {
			if (version !== optionsRequestVersion) return;
			optionError = 'Failed to load market options.';
			if (!seriesLoadKey) loading = false;
		} finally {
			if (version === optionsRequestVersion) loadingOptions = false;
		}
	};

	const refreshMarketData = async () => {
		if (loadingOptions || !league) return;
		const version = loader.requestVersion;
		const payload = await fetchMarketOptions(league);
		if (version !== loader.requestVersion || payload.league !== league) return;
		storeMarketOptions(payload);

		leagueOptions = payload.leagues;
		await loadHistories(version);
		if (version !== loader.requestVersion) return;
		const latest = payload.latest;
		if (latest === leagueLatest && loader.entries.size > 0) return;

		const previousLatest = leagueLatest;
		leagueLatest = latest;
		if (!marketFile) return;

		if (
			!loading && loader.entries.size > 0 && previousLatest !== null && latest !== null &&
			latest > previousLatest && latest - previousLatest <= MAX_SERIES_SPAN_SECONDS
		) {
			const loaded = await fetchRange(previousLatest + 1, latest, { currentRequestVersion: version });
			if (!loaded && version === loader.requestVersion) leagueLatest = previousLatest;
			return;
		}

		await loadDataForSelectedPair(false);
	};

	const onRealmChange = (nextRealm: Realm) => {
		realm = nextRealm;
		reversalOverride = null;
		comparisons = [];
		error = '';
		invalidateSeries();
		void loadMarketSelection(league || undefined, 'No market files available for selected realm.');
	};

	const onLeagueChange = (nextLeague: string) => {
		league = nextLeague;
		reversalOverride = null;
		error = '';
		invalidateSeries();
		void loadMarketSelection(league, 'No market files available for selected league.');
	};

	const saveLayout = (layout: ChartLayout) => {
		chartLayout = layout;
		saveChartLayout(window.localStorage, layout);
	};

	const updateLayout = (layout: ChartLayout) => {
		saveLayout(layout);
		chartView?.applyIndicatorLayout(layout);
	};

	const nextIndicatorId = (entries: ChartIndicator[]) =>
		entries.reduce((largest, { id }) => Math.max(largest, id), 0) + 1;

	const addIndicator = (type: IndicatorType) => {
		const technical = chartLayout.technical;
		updateLayout({ ...chartLayout, technical: [...technical, configureTechnical(nextIndicatorId(technical), type)] });
	};

	const addMarketIndicator = (type: MarketIndicatorType) => {
		const market = chartLayout.market;
		updateLayout({ ...chartLayout, market: [...market, configureMarket(nextIndicatorId(market), type)] });
	};

	const configureIndicator = (indicator: ChartIndicator) => { settingsIndicatorKey = indicatorKey(indicator); };

	const patchIndicator = (indicator: ChartIndicator, patch: Record<string, unknown>) => {
		if ('placement' in indicator) {
			const technical = chartLayout.technical.map((entry) => entry.id === indicator.id
				? configureTechnical(entry.id, entry.type, { ...entry, ...patch }) : entry);
			updateLayout({ ...chartLayout, technical });
		} else {
			const market = chartLayout.market.map((entry) => entry.id === indicator.id
				? configureMarket(entry.id, entry.type, { ...entry, ...patch }) : entry);
			updateLayout({ ...chartLayout, market });
		}
	};

	const toggleIndicator = (indicator: ChartIndicator) => patchIndicator(indicator, { hidden: !indicator.hidden });

	const removeIndicator = (indicator: ChartIndicator) => {
		const key = indicatorKey(indicator);
		const paneSizes = { ...chartLayout.paneSizes };
		delete paneSizes[key];
		if (settingsIndicatorKey === key) settingsIndicatorKey = null;
		if ('placement' in indicator) {
			updateLayout({ ...chartLayout, paneSizes, technical: chartLayout.technical.filter(({ id }) => id !== indicator.id) });
		} else {
			updateLayout({ ...chartLayout, paneSizes, market: chartLayout.market.filter(({ id }) => id !== indicator.id) });
		}
	};

	const updateIndicatorSetting = (key: string, value: SettingValue) => {
		if (settingsIndicator) patchIndicator(settingsIndicator, { [key]: value });
	};

	const updateIndicatorType = (type: IndicatorType) => {
		const indicator = settingsIndicator;
		if (!indicator || !('placement' in indicator)) return;
		const technical = chartLayout.technical.map((entry) => entry.id === indicator.id
			? changeTechnicalType(entry, type) : entry);
		updateLayout({ ...chartLayout, technical });
	};

	onMount(() => {
		hydrateSelectionFromUrl();
		urlSyncEnabled = true;
		pairBookmarks = readPairBookmarks(window.localStorage);
		chartLayout = loadChartLayout(window.localStorage);
		chartView?.applyIndicatorLayout(chartLayout);
		chartView?.applyTimeZone(selectedTimeZone);
		const viewport = window.matchMedia('(max-width: 899px)');
		const setViewport = () => {
			mobile = viewport.matches;
			mobileMarketsOpen = false;
			drawingToolsOpen = false;
		};
		setViewport();
		viewport.addEventListener('change', setViewport);
		try { desktopMarketsOpen = localStorage.getItem(MARKET_PANEL_KEY) === 'true'; } catch { /* Storage is optional. */ }

		void loadMarketSelection(league || undefined);

		const stopHourlyRefresh = startHourlyRefresh(() => {
			void refreshMarketData().catch(() => {});
		});

		return () => {
			stopHourlyRefresh();
			viewport.removeEventListener('change', setViewport);
			optionsRequestVersion++;
			loader.bump();
			const raw = chartView?.exportDrawingsJson();
			if (raw != null) persistDrawings(raw);
		};
	});
</script>

<svelte:head>
	<title>{selectedPair ? `${selectedPair.label}${league ? ` · ${league}` : ''}` : 'Chart'} | PoE Charts</title>
</svelte:head>

{#snippet comparisonControls()}
	{#if chartView && selectedPair && mainHistory && (comparisonWindow || range === 'all')}
		{#each comparisons as name (name)}
			{@const history = histories?.find(h => h.league === name)}
			{#if history}
				<ComparisonLeague {realm} {history} mainFirst={mainHistory.first} base={selectedPair.base.path}
					quote={selectedPair.quote.path} reverse={displayedReversed} hours={barSizeHours}
					mode={chartMode} window={windowForComparison(history)} hue={colorFor(name)} chart={chartView}
					onloadingchange={(pending) => {
						if (pending) loadingComparisons.add(name);
						else loadingComparisons.delete(name);
					}}
					onforwardempty={(end, latest) => comparisonForwardStops.set(name, { end, latest })}
					onremove={() => changeComparisons(comparisons.filter(other => other !== name))} />
			{/if}
		{/each}
	{/if}
{/snippet}

{#snippet drawingActions()}
	<div class="drawing-actions">
		<button type="button" disabled={loading || !selectedPair} onclick={openImportDrawings}>Import drawings</button>
		<button type="button" disabled={loading || !selectedPair} onclick={exportDrawings}>Export drawings</button>
	</div>
{/snippet}

{#snippet workspace(toolbar: Snippet, identity: Snippet)}
	<div class="chart-layout" class:with-markets={marketsOpen && !mobile}>
		<ChartMarkets origin={overviewOrigin?.input} {realm} league={loadingOptions ? '' : league} pairs={loadingOptions ? [] : marketPairs} bookmarks={pairBookmarks}
			activePair={marketFile} open={marketsOpen} {mobile} onclose={closeMarkets} onselect={selectListedPair} />
		<PriceChart
			bind:this={chartView}
			{loading}
			{error}
			{toolbar}
			{identity}
			{mobile}
			{drawingToolsOpen}
			{drawingActions}
			onclosedrawingtools={() => { drawingToolsOpen = false; }}
			onvisiblechange={(visible) => void maybeLoadMoreForVisibleRange(visible.start, visible.end, visible.panningRight, visible.atRightEdge)}
			ondrawingchange={persistDrawings}
			onpanesizeschange={(paneSizes) => saveLayout({ ...chartLayout, paneSizes })}
			onconfigureindicator={configureIndicator}
			ontoggleindicator={toggleIndicator}
			onremoveindicator={removeIndicator}
		/>
	</div>
{/snippet}

<ChartControls
	{comparisonControls} {comparisonOptions} {comparisonHint} comparisonCount={comparisons.length}
	onaddcomparison={name => changeComparisons([...comparisons, name])}
	{realm} {league} {leagueOptions} {leagueLatest} {marketsHref} {chartHref}
	{range} {barSizeHours} {selectedPair} {marketPairs}
	rate={displayedRate} reversed={displayedReversed}
	bookmarked={isPairBookmarked(pairBookmarks, baseCurrencyKey, quoteCurrencyKey)}
	{loading} {loadingOptions} {optionError} autoReverse={autoReverseIfQuoteLower}
	timeZone={selectedTimeZone} timeZoneOptions={TIMEZONE_OPTIONS} {chartMode}
	{marketsOpen} {mobile} {workspace}
	indicatorConfigs={chartLayout.technical} marketIndicatorConfigs={chartLayout.market}
	onrealmchange={onRealmChange} onleaguechange={onLeagueChange}
	onretryoptions={() => void onLeagueChange(league)}
	onselectpair={selectPair}
	onrangechange={onRangeChange} onbarsizechange={onBarSizeChange}
	ontimechange={(timeZone) => { selectedTimeZone = timeZone; chartView?.applyTimeZone(timeZone); }}
	onmodechange={(mode) => { chartMode = mode; chartView?.onModeChange(mode, barSizeHours); }}
	onrefresh={() => void loadDataForSelectedPair(false)}
	onbookmark={togglePairBookmark}
	onreverse={() => {
		reversalOverride = !displayedReversed;
		rebuildSeriesFromLoadedEntries(true, false);
	}}
	onautoreverse={(active) => {
		autoReverseIfQuoteLower = active;
		reversalOverride = null;
		rebuildSeriesFromLoadedEntries(true, false);
	}}
	onmarkets={() => setMarketsOpen(!marketsOpen)}
	ondrawingtools={() => { drawingToolsOpen = true; }}
	onaddindicator={addIndicator}
	onaddmarketindicator={addMarketIndicator}
	onconfigureindicator={configureIndicator}
	ontoggleindicator={toggleIndicator}
	onremoveindicator={removeIndicator}
	onexportdrawings={exportDrawings} onimportdrawings={openImportDrawings}
/>

<Sheet open={!!settingsIndicator} title={settingsIndicator ? indicatorLabel(settingsIndicator) : 'Indicator settings'}
	onclose={() => { settingsIndicatorKey = null; }}>
	{#if settingsIndicator}
		<IndicatorSettings indicator={settingsIndicator} onchange={updateIndicatorSetting} ontypechange={updateIndicatorType} />
	{/if}
</Sheet>

<DrawingDataModal open={showDrawingDataModal} mode={drawingModalMode} bind:text={drawingDataText} error={drawingImportError}
	onclose={() => (showDrawingDataModal = false)} onimport={importDrawings} />

<style>
	.chart-layout {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: grid;
		grid-template: "plot" minmax(0, 1fr) / minmax(0, 1fr);
	}
	.chart-layout.with-markets { grid-template: "plot markets" minmax(0, 1fr) / minmax(0, 1fr) clamp(15rem, 22vw, 19rem); }
	.drawing-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.85rem; }
</style>
