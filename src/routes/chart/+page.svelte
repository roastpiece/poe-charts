<script lang="ts">
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { isStandardLeague } from '#lib/common/leagueNames.ts';
	import { isPermanentLeague } from '#lib/common/leagueSummaries.ts';
	import ComparisonLeague from '#lib/chart/ComparisonLeague.svelte';
	import { comparisonLookaheadSeconds, dayOffset } from '#lib/chart/comparisonRange.ts';
	import { getMarketOptions, getPairHistory } from '#lib/chart/market.remote.ts';
	import { trackPageView } from '#lib/analytics/siteViews.ts';
	import { browserAnalyticsOptedOut, randomHex } from '#lib/analytics/preferences.ts';
	import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import ChartControls from '#lib/chart/ChartControls.svelte';
	import DrawingDataModal from '#lib/chart/DrawingDataModal.svelte';
	import PriceChart from '#lib/chart/PriceChart.svelte';
	import { buildChartSeries } from '#lib/chart/candles.ts';
	import { createTimeZoneOptions } from '#lib/chart/constants.ts';
	import {
		getQuoteOptionsFromPairs,
		syncPairSelectionState
	} from '#lib/chart/pairs.ts';
	import {
		hydrateIndicatorConfigs,
		loadPairDrawings,
		loadPairIndicatorsRaw,
		loadPairMarketIndicators,
		readPairBookmarks,
		savePairDrawings,
		savePairIndicators,
		savePairMarketIndicators,
		togglePairBookmarkList,
		writePairBookmarks
	} from '#lib/chart/persistence.ts';
	import { defaultBarSizeHours, rangeHours, type RangeValue } from '#lib/chart/ranges.ts';
	import { parseRealm, type Realm } from '#lib/common/realm.ts';
	import { MAX_SERIES_SPAN_SECONDS } from '#lib/common/seriesLimits.ts';
	import { AUTO_LOAD_MARGIN_SECONDS, MIN_AUTO_LOAD_CHUNK_SECONDS, SeriesLoader } from '#lib/chart/seriesLoad.ts';
	import type {
		ChartMode,
		CurrencyOption,
		IndicatorConfig,
		IndicatorPlacement,
		IndicatorType,
		LeagueOption,
		MarketIndicatorConfig,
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
	let baseCurrencyOptions = $state<CurrencyOption[]>([]);
	let quoteCurrencyOptions = $state<CurrencyOption[]>([]);
	let leagueInput = $state('');
	let baseCurrencyKey = $state('Metadata_Items_Currency_CurrencyRerollRare');
	let quoteCurrencyKey = $state('Metadata_Items_Currency_CurrencyModValues');
	let baseCurrencyInput = $state('');
	let quoteCurrencyInput = $state('');
	let showStaleLeagues = $state(false);
	const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	let selectedTimeZone = $state(browserTimeZone);
	let urlSyncEnabled = false;
	let forcePairReverse = $state(false);
	let autoReverseIfQuoteLower = $state(true);
	let indicatorConfigs = $state<IndicatorConfig[]>([]);
	let marketIndicatorConfigs = $state<MarketIndicatorConfig[]>([]);
	let pendingIndicatorType = $state<IndicatorType>('simple-moving-average');
	let pendingIndicatorPlacement = $state<IndicatorPlacement>('overlay');
	let drawingDataText = $state('');
	let showDrawingDataModal = $state(false);
	let drawingModalMode = $state<'import' | 'export'>('export');
	let chartMode = $state<ChartMode>('raw-range-candles');
	let barSizeHours = $state(1);
	let pairBookmarks = $state<PairBookmark[]>([]);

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
	let autoPairReversed = $state(false);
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
		if (typeof window === 'undefined') return;
		const { persistedRealm, persistedBase, persistedQuote, persistedLeague } = getPersistedPairContext();
		if (!persistedBase || !persistedQuote || !persistedLeague) return;
		savePairDrawings(window.localStorage, persistedRealm, persistedLeague, persistedBase, persistedQuote, raw);
	};

	const persistCurrentPairIndicators = () => {
		if (typeof window === 'undefined') return;
		const { persistedRealm, persistedBase, persistedQuote, persistedLeague } = getPersistedPairContext();
		if (!persistedBase || !persistedQuote || !persistedLeague) return;
		savePairIndicators(
			window.localStorage,
			persistedRealm,
			persistedLeague,
			persistedBase,
			persistedQuote,
			indicatorConfigs
		);
		savePairMarketIndicators(
			window.localStorage,
			persistedRealm,
			persistedLeague,
			persistedBase,
			persistedQuote,
			marketIndicatorConfigs
		);
	};

	const restoreDrawingsForSelectedPair = () => {
		if (typeof window === 'undefined') return;
		if (!baseCurrencyKey || !quoteCurrencyKey || !league) return;
		const drawings = loadPairDrawings(window.localStorage, realm, league, baseCurrencyKey, quoteCurrencyKey);
		chartView?.replaceDrawings(drawings);
	};

	const refreshIndicators = () => {
		chartView?.refreshIndicators(indicatorConfigs);
	};

	const restoreIndicatorsForSelectedPair = () => {
		if (typeof window === 'undefined') return;
		if (!baseCurrencyKey || !quoteCurrencyKey || !league) return;

		const rawIndicators = loadPairIndicatorsRaw(window.localStorage, realm, league, baseCurrencyKey, quoteCurrencyKey);
		if (!rawIndicators) {
			indicatorConfigs = [];
			refreshIndicators();
		} else {
			indicatorConfigs = hydrateIndicatorConfigs(rawIndicators);
			refreshIndicators();
		}
		marketIndicatorConfigs = loadPairMarketIndicators(
			window.localStorage,
			realm,
			league,
			baseCurrencyKey,
			quoteCurrencyKey
		);
		chartView?.refreshMarketIndicators(marketIndicatorConfigs);
	};

	const exportDrawings = () => {
		const raw = chartView?.exportDrawingsJson();
		if (raw == null) return;
		try {
			drawingDataText = JSON.stringify(JSON.parse(raw), null, 2);
		} catch {
			drawingDataText = raw;
		}
		drawingModalMode = 'export';
		showDrawingDataModal = true;
	};

	const openImportDrawings = () => {
		drawingModalMode = 'import';
		showDrawingDataModal = true;
	};

	const importDrawings = () => {
		if (!chartView || !drawingDataText.trim()) return;
		try {
			chartView.importDrawingsJson(drawingDataText);
			const raw = chartView.exportDrawingsJson();
			if (raw != null) persistDrawings(raw);
			showDrawingDataModal = false;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not import drawings';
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
			leagueInput = leagueParam;
		}

		if (baseParam && baseParam.length > 0) baseCurrencyKey = baseParam;
		if (quoteParam && quoteParam.length > 0) quoteCurrencyKey = quoteParam;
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
		if (url.href !== window.location.href) replaceState(url, page.state);
	};

	const syncCurrencyInputs = () => {
		const selectedBase = baseCurrencyOptions.find((entry) => entry.key === baseCurrencyKey);
		const selectedQuote = quoteCurrencyOptions.find((entry) => entry.key === quoteCurrencyKey);
		baseCurrencyInput = selectedBase ? selectedBase.label : baseCurrencyKey;
		quoteCurrencyInput = selectedQuote ? selectedQuote.label : quoteCurrencyKey;
		leagueInput = league;
	};

	const syncPairSelection = () => {
		const nextState = syncPairSelectionState({
			marketPairs,
			baseCurrencyKey,
			quoteCurrencyKey
		});
		baseCurrencyOptions = nextState.baseCurrencyOptions;
		quoteCurrencyOptions = nextState.quoteCurrencyOptions;
		baseCurrencyKey = nextState.baseCurrencyKey;
		quoteCurrencyKey = nextState.quoteCurrencyKey;
		marketFile = nextState.marketFile;
		if (marketPairs.length === 0) {
			baseCurrencyInput = '';
			quoteCurrencyInput = '';
		}
		syncCurrencyInputs();
		syncSelectionToUrl();
	};

	const seriesTitle = (shouldReverse: boolean): string | undefined => {
		return shouldReverse
			? baseCurrencyOptions.find((option) => option.key === baseCurrencyKey)?.label
			: quoteCurrencyOptions.find((option) => option.key === quoteCurrencyKey)?.label;
	};

	const rebuildSeriesFromLoadedEntries = (fitContent = false, preservePriceRange = true) => {
		if (!activeBaseCurrency || !activeQuoteCurrency) return;

		const allEntries = Array.from(loader.entries.values()).sort((a, b) => a.timestamp - b.timestamp);
		if (allEntries.length === 0) {
			chartView?.render([], [], [], {
				fitContent,
				preservePriceRange,
				chartMode,
				barSizeHours,
				indicatorConfigs,
				marketIndicatorConfigs,
				indicators: false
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
			forcePairReverse,
			autoReverseIfQuoteLower,
			barSizeHours
		});
		autoPairReversed = built.autoPairReversed;

		chartView?.render(built.candles, built.volumes, built.stocks, {
			fitContent,
			preservePriceRange,
			title: seriesTitle(built.shouldReverse),
			chartMode,
			barSizeHours,
			indicatorConfigs,
			marketIndicatorConfigs,
			indicators: true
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
			persistCurrentPairIndicators();
		}
		const initial = selectingPair && (
			loadedPairRealm !== realm || loadedPairLeague !== league ||
			loadedPairBaseCurrency !== baseCurrencyKey || loadedPairQuoteCurrency !== quoteCurrencyKey
		);
		const load = loadData(initial, initialSelection);
		const version = loader.requestVersion;
		await load;
		if (version !== loader.requestVersion) return;
		loadedPairRealm = realm;
		loadedPairLeague = league;
		loadedPairBaseCurrency = baseCurrencyKey;
		loadedPairQuoteCurrency = quoteCurrencyKey;
		restoreDrawingsForSelectedPair();
		restoreIndicatorsForSelectedPair();
	};

	const onBaseCurrencyChange = () => {
		quoteCurrencyOptions = getQuoteOptionsFromPairs(marketPairs, baseCurrencyKey);
		quoteCurrencyKey = '';
		quoteCurrencyInput = '';
		marketFile = '';
		selection = undefined;
		loader.bump();
		loading = false;
		syncSelectionToUrl();
	};

	const onQuoteCurrencyChange = async () => {
		if (!quoteCurrencyKey) return;
		syncPairSelection();
		if (!marketFile) return;
		await loadDataForSelectedPair();
	};

	const selectBookmarkedPair = async (pair: MarketPairOption) => {
		baseCurrencyKey = pair.base.key;
		quoteCurrencyOptions = getQuoteOptionsFromPairs(marketPairs, baseCurrencyKey);
		quoteCurrencyKey = pair.quote.key;
		syncPairSelection();
		await loadDataForSelectedPair();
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

	const loadOptions = async (nextLeague?: string) => {
		const version = ++optionsRequestVersion;
		loadingOptions = true;
		optionError = '';

		try {
			const query = getMarketOptions({ realm, league: nextLeague || undefined });
			if (query.ready || query.error) await query.refresh();
			const payload = await query;
			if (version !== optionsRequestVersion) return false;

			leagueOptions = payload.leagues;
			league = payload.league;
			leagueInput = league;
			leagueLatest = payload.latest;
			marketPairs = payload.marketPairs;

			syncPairSelection();
			return true;
		} catch {
			if (version === optionsRequestVersion) optionError = 'Failed to load market options.';
			return false;
		} finally {
			if (version === optionsRequestVersion) loadingOptions = false;
		}
	};

	const refreshMarketData = async () => {
		if (loadingOptions || !league) return;
		const version = loader.requestVersion;
		const query = getMarketOptions({ realm, league });
		await query.refresh();
		const payload = await query;
		if (version !== loader.requestVersion || payload.league !== league) return;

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

	const onRealmChange = async () => {
		comparisons = [];
		loading = true;
		error = '';
		loader.bump();
		resetLoadedData();
		const options = loadOptions(league || undefined);
		const version = optionsRequestVersion;
		const loaded = await options;
		if (version !== optionsRequestVersion) return;
		if (!loaded) {
			loading = false;
			return;
		}
		if (!marketFile) {
			error = 'No market files available for selected realm.';
			loading = false;
			return;
		}
		void loadDataForSelectedPair();
	};

	const onLeagueChange = async () => {
		loading = true;
		error = '';
		loader.bump();
		resetLoadedData();
		const options = loadOptions(league);
		const version = optionsRequestVersion;
		const loaded = await options;
		if (version !== optionsRequestVersion) return;
		if (!loaded) {
			loading = false;
			return;
		}
		if (!marketFile) {
			error = 'No market files available for selected league.';
			loading = false;
			return;
		}
		void loadDataForSelectedPair();
	};

	const onIndicatorsChange = () => {
		refreshIndicators();
		persistCurrentPairIndicators();
	};

	const onMarketIndicatorsChange = () => {
		chartView?.refreshMarketIndicators(marketIndicatorConfigs);
		persistCurrentPairIndicators();
	};

	onMount(() => {
		hydrateSelectionFromUrl();
		urlSyncEnabled = true;
		pairBookmarks = readPairBookmarks(window.localStorage);
		chartView?.applyTimeZone(selectedTimeZone);

		void (async () => {
			loading = true;
			const options = loadOptions(league || undefined);
			const version = optionsRequestVersion;
			const loaded = await options;
			if (version !== optionsRequestVersion) return;
			if (!loaded || !marketFile) {
				loading = false;
				return;
			}
			syncSelectionToUrl();
			await loadDataForSelectedPair();
		})();

		const stopHourlyRefresh = startHourlyRefresh(() => {
			void refreshMarketData().catch(() => {});
		});

		return () => {
			stopHourlyRefresh();
			optionsRequestVersion++;
			loader.bump();
			const raw = chartView?.exportDrawingsJson();
			if (raw != null) persistDrawings(raw);
			persistCurrentPairIndicators();
		};
	});
</script>

<svelte:head>
	<title
		>{baseCurrencyInput && quoteCurrencyInput
			? `${baseCurrencyInput} / ${quoteCurrencyInput}${league ? ` — ${league}` : ''}`
			: 'Currency Chart'} | PoE Charts</title
	>
</svelte:head>

<main class="page">
	<div class="app-shell">
		{#snippet comparisonControls()}
			{#if chartView && selectedPair && mainHistory && (comparisonWindow || range === 'all')}
				{#each comparisons as name (name)}
					{@const history = histories?.find(h => h.league === name)}
					{#if history}
						<ComparisonLeague {realm} {history} mainFirst={mainHistory.first} base={selectedPair.base.path}
							quote={selectedPair.quote.path} reverse={forcePairReverse || autoPairReversed} hours={barSizeHours}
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
		<ChartControls
			{comparisonControls}
			{comparisonOptions}
			{comparisonHint}
			onaddcomparison={name => changeComparisons([...comparisons, name])}
			bind:realm
			bind:league
			bind:leagueInput
			bind:showStaleLeagues
			bind:range
			{barSizeHours}
			bind:baseCurrencyKey
			bind:quoteCurrencyKey
			bind:baseCurrencyInput
			bind:quoteCurrencyInput
			bind:selectedTimeZone
			bind:chartMode
			bind:forcePairReverse
			bind:autoReverseIfQuoteLower
			bind:pendingIndicatorType
			bind:pendingIndicatorPlacement
			bind:indicatorConfigs
			bind:marketIndicatorConfigs
			{pairBookmarks}
			{leagueOptions}
			{marketPairs}
			{baseCurrencyOptions}
			{quoteCurrencyOptions}
			{leagueLatest}
			{loading}
			{loadingOptions}
			{optionError}
			{autoPairReversed}
			timeZoneOptions={TIMEZONE_OPTIONS}
			onrealmchange={onRealmChange}
			onleaguechange={onLeagueChange}
			onbasechange={onBaseCurrencyChange}
			onquotechange={onQuoteCurrencyChange}
			onrangechange={onRangeChange}
			onbarsizechange={onBarSizeChange}
			ontimezonechange={(timeZone) => {
				selectedTimeZone = timeZone;
				chartView?.applyTimeZone(timeZone);
			}}
			onchartmodechange={(mode) => {
				chartMode = mode;
				chartView?.onModeChange(mode, barSizeHours);
			}}
			onrefresh={() => loadDataForSelectedPair(false)}
			ontogglebookmark={togglePairBookmark}
			onselectbookmark={selectBookmarkedPair}
			onvisualizationchange={(next) => {
				forcePairReverse = next.forcePairReverse;
				autoReverseIfQuoteLower = next.autoReverseIfQuoteLower;
				if (loader.entries.size === 0) return;
				rebuildSeriesFromLoadedEntries(true, false);
			}}
			onindicatorschange={onIndicatorsChange}
			onmarketindicatorschange={onMarketIndicatorsChange}
			onexportdrawings={exportDrawings}
			onimportdrawings={openImportDrawings}
		/>
		<PriceChart
			bind:this={chartView}
			{loading}
			{error}
			onvisiblechange={(visible) => void maybeLoadMoreForVisibleRange(visible.start, visible.end, visible.panningRight, visible.atRightEdge)}
			ondrawingchange={persistDrawings}
		/>
	</div>

	<DrawingDataModal
		open={showDrawingDataModal}
		mode={drawingModalMode}
		bind:text={drawingDataText}
		onclose={() => (showDrawingDataModal = false)}
		onimport={importDrawings}
	/>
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
	}
</style>
