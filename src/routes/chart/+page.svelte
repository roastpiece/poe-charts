<script lang="ts">
	import { page } from '$app/state';
	import { trackPageView } from '#lib/analytics/siteViews.ts';
	import { browserAnalyticsOptedOut, randomHex } from '#lib/analytics/preferences.ts';
	import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
	import { onMount } from 'svelte';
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
		OptionsResult,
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
		url.searchParams.set('realm', realm);
		url.searchParams.set('league', league);
		url.searchParams.set('base', baseCurrencyKey);
		url.searchParams.set('quote', quoteCurrencyKey);
		window.history.replaceState(window.history.state, '', url);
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
		options: { fitContent?: boolean; currentRequestVersion: number; initial?: boolean },
		currentSelection?: ChartSelection
	) => {
		let initialRetryKey: string | undefined;
		if (currentSelection && !currentSelection.loaded && page.data.serverAnalyticsEnabled && browserAnalyticsOptedOut()) {
			initialRetryKey = currentSelection.retryKey ??= randomHex(16);
		}

		const success = await loader.fetchRange(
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
			success && loader.entries.size > 0 && options.currentRequestVersion === loader.requestVersion &&
			currentSelection && currentSelection === selection && !currentSelection.loaded
		) {
			currentSelection.loaded = true;
			trackPageView(page.data.browserAnalyticsEnabled, { path: '/chart', ...currentSelection });
		}
		return success;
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
			const end = leagueLatest ?? Math.floor(Date.now() / 1000);
			const windowHours = rangeHours(range);
			if (windowHours == null) {
				let chunkEnd = end;
				let sawTicks = false;
				while (chunkEnd > 0) {
					const chunkStart = Math.max(0, chunkEnd - MAX_SERIES_SPAN_SECONDS);
					const before = loader.entries.size;
					const loaded = await fetchRange(chunkStart, chunkEnd, {
						fitContent: false,
						currentRequestVersion,
						initial
					}, initialSelection);
					if (currentRequestVersion !== loader.requestVersion) return;
					if (!loaded) return;
					if (loader.entries.size === before) break;
					sawTicks = true;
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
		if (selectingPair && marketFile && (selection?.base !== baseCurrencyKey || selection.quote !== quoteCurrencyKey)) {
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

	const maybeLoadMoreForVisibleRange = async (visibleStart: number, visibleEnd: number) => {
		if (loading) return;
		if (loadedStart == null || loadedEnd == null) return;

		const currentRequestVersion = loader.requestVersion;
		const chunkSeconds = Math.max((rangeHours(range) ?? 24 * 30) * 3600, MIN_AUTO_LOAD_CHUNK_SECONDS);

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

	const requestOptions = (nextLeague?: string, cache?: RequestCache) => {
		const params = new URLSearchParams({ realm });
		if (nextLeague) params.set('league', nextLeague);
		return fetch(`/api/market-options?${params}`, { cache });
	};

	const loadOptions = async (nextLeague?: string) => {
		loadingOptions = true;
		optionError = '';

		const response = await requestOptions(nextLeague);
		const payload = (await response.json()) as OptionsResult;

		if (!response.ok) {
			optionError = payload.error ?? 'Failed to load market options.';
			loadingOptions = false;
			return false;
		}

		leagueOptions = payload.leagues;
		league = payload.league;
		leagueInput = league;
		leagueLatest = typeof payload.latest === 'number' ? payload.latest : null;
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

	const refreshMarketData = async () => {
		if (loadingOptions || !league) return;
		const version = loader.requestVersion;
		const response = await requestOptions(league, 'no-cache');
		if (!response.ok) return;

		const payload = (await response.json()) as OptionsResult;
		if (version !== loader.requestVersion || payload.league !== league) return;

		leagueOptions = payload.leagues;
		const latest = typeof payload.latest === 'number' ? payload.latest : null;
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
		loading = true;
		error = '';
		loader.bump();
		resetLoadedData();
		const loaded = await loadOptions(league || undefined);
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
		const loaded = await loadOptions(league);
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
			const loaded = await loadOptions(league || undefined);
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
		<ChartControls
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
			onvisiblechange={(visible) => void maybeLoadMoreForVisibleRange(visible.start, visible.end)}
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
