import { page } from '$app/state';
import { afterNavigate, goto } from '$app/navigation';
import { isStandardLeague } from '#lib/common/leagueNames.ts';
import { isPermanentLeague } from '#lib/common/leagueSummaries.ts';
import { comparisonLookaheadSeconds, dayOffset } from '#lib/chart/comparisonRange.ts';
import { marketOptionsCacheKey, readMarketOptionsCache, readMarketOptionsMemory, writeMarketOptionsCache } from '#lib/chart/marketOptionsCache.ts';
import { getPairHistory } from '#lib/chart/market.remote.ts';
import { trackPageView } from '#lib/analytics/siteViews.ts';
import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
import { SvelteMap } from 'svelte/reactivity';
import { displayedMarketBase } from '#lib/common/marketQuote.ts';
import { buildChartSeries, getRepresentativeRate } from '#lib/chart/candles.ts';
import { syncPairSelectionState } from '#lib/chart/pairs.ts';
import { defaultBarSizeHours, rangeHours, type RangeValue } from '#lib/chart/ranges.ts';
import { parseRealm, type Realm } from '#lib/common/realm.ts';
import { MAX_SERIES_SPAN_SECONDS } from '#lib/common/seriesLimits.ts';
import { AUTO_LOAD_MARGIN_SECONDS, MIN_AUTO_LOAD_CHUNK_SECONDS, SeriesLoader } from '#lib/chart/seriesLoad.ts';
import { ComparisonSeries } from '#lib/chart/comparisons/ComparisonSeries.svelte.ts';
import { onMount, untrack } from 'svelte';
import type { PlotComparison, PlotPair, PlotSeries, VisibleRange } from '#lib/chart/plot/inputs.ts';
import type { LeagueOption, MarketOptions, MarketPairOption, PairHistory } from '#lib/chart/types.ts';

export function createChartData() {
	let series = $state.raw<PlotSeries | null>(null);
	let drawingPair = $state.raw<PlotPair | null>(null);

	const loader = new SeriesLoader();
	type ChartSelection = {
		base: string;
		quote: string;
		realm: Realm;
		league: string;
		loaded: boolean;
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

	let urlSyncEnabled = false;
	let reversalOverride = $state<boolean | null>(null);
	let displayedRate = $state<number | null>(null);
	let displayedReversed = $state(false);
	let autoReverseIfQuoteLower = $state(false);
	let overviewOrder: { key: string; base: string; confirmed: boolean } | undefined;

	let barSizeHours = $state(1);

	let histories = $state.raw<PairHistory[] | null>(null);
	let historyError = $state('');
	let comparisons = $state<string[]>([]);
	const hues = new Map<string, number>();
	const colorFor = (name: string) => {
		if (!hues.has(name)) hues.set(name, (275 + hues.size * 137.508) % 360);
		return hues.get(name)!;
	};
	const comparisonSources = new SvelteMap<string, ComparisonSeries>();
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
		const stop = comparisonSources.get(history.league)?.forwardStop;
		return stop && history.last <= stop.latest ? stop : undefined;
	};

	const activeComparisons = $derived(comparisons.flatMap((name) => {
		const history = histories?.find((entry) => entry.league === name);
		return history && mainHistory ? [{ history, offset: dayOffset(mainHistory.first, history.first) }] : [];
	}));

	$effect(() => {
		const active = activeComparisons;
		const targetRealm = realm;
		const window = comparisonWindow;
		untrack(() => {
			const names = new Set(active.map(({ history }) => history.league));
			for (const [name, source] of comparisonSources) {
				if (names.has(name)) continue;
				source.dispose();
				comparisonSources.delete(name);
			}
			for (const { history, offset } of active) {
				let source = comparisonSources.get(history.league);
				if (!source || source.realm !== targetRealm || source.file !== history.file || source.offset !== offset) {
					source?.dispose();
					source = new ComparisonSeries(targetRealm, history.file, offset);
					comparisonSources.set(history.league, source);
				}
				source.update(history, window);
			}
		});
	});

	const comparisonRows = $derived(Array.from(comparisonSources, ([name, source]) =>
		({ name, hue: colorFor(name), error: source.error })));
	const plotComparisons = $derived<PlotComparison[]>(Array.from(comparisonSources, ([name, source]) => {
		const { candles, volumes } = buildChartSeries({
			entries: source.entries,
			baseCurrency: activeBaseCurrency, quoteCurrency: activeQuoteCurrency, reversed: displayedReversed, barSizeHours
		});
		return { name, hue: colorFor(name), candles, volumes };
	}));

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
			const key = selectionKey();
			const history = rows.find((row) => row.league === league && row.file === marketFile);
			if (history && (overviewOrder?.key !== key || !overviewOrder.confirmed)) {
				const orderChanged = overviewOrder?.key !== key || overviewOrder.base !== history.displayedBase;
				overviewOrder = { key, base: history.displayedBase, confirmed: true };
				if (orderChanged && series && reversalOverride === null) rebuildSeriesFromLoadedEntries(false, false);
			}
			historyError = '';
			changeComparisons(comparisons);
		} catch {
			if (version === loader.requestVersion) historyError = 'Could not load comparison leagues.';
		}
	};

	let activeBaseCurrency = $state('');
	let activeQuoteCurrency = $state('');
	let loadedPair: PlotPair | null = null;
	let loadedStart: number | null = null;
	let loadedEnd: number | null = null;
	let mainForwardStop: { latest: number | null } | undefined;
	let mainForwardRequest: number | undefined;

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

	const rebuildSeriesFromLoadedEntries = (fitContent = false, preservePriceRange = true, followLatest = false) => {
		if (!activeBaseCurrency || !activeQuoteCurrency) return;

		const allEntries = Array.from(loader.entries.values()).sort((a, b) => a.timestamp - b.timestamp);
		if (allEntries.length === 0) {
			series = { candles: [], volumes: [], stocks: [], fitContent, preservePriceRange };
			loadedStart = null;
			loadedEnd = null;
			return;
		}

		loadedStart = allEntries[0].timestamp;
		loadedEnd = allEntries[allEntries.length - 1].timestamp;

		const key = selectionKey();
		const storedRate = getRepresentativeRate(allEntries, activeBaseCurrency, activeQuoteCurrency);
		const defaultBase = overviewOrder?.key === key ? overviewOrder.base
			: displayedMarketBase(activeBaseCurrency, activeQuoteCurrency, storedRate);
		if (overviewOrder?.key !== key && storedRate != null) overviewOrder = { key, base: defaultBase, confirmed: false };
		const overviewReversed = defaultBase === activeQuoteCurrency;
		const overviewRate = overviewReversed ? getRepresentativeRate(allEntries, activeQuoteCurrency, activeBaseCurrency) : storedRate;
		const reversed = reversalOverride ?? (autoReverseIfQuoteLower && overviewRate != null && overviewRate > 0 && overviewRate < 1
			? !overviewReversed : overviewReversed);
		const built = buildChartSeries({
			entries: allEntries,
			baseCurrency: activeBaseCurrency,
			quoteCurrency: activeQuoteCurrency,
			reversed,
			barSizeHours
		});
		const orientationChanged = reversed !== displayedReversed;
		displayedReversed = reversed;
		const rate = reversed === overviewReversed ? overviewRate
			: getRepresentativeRate(allEntries, reversed ? activeQuoteCurrency : activeBaseCurrency,
				reversed ? activeBaseCurrency : activeQuoteCurrency);
		displayedRate = rate != null && rate > 0 ? rate : null;

		series = {
			candles: built.candles, volumes: built.volumes, stocks: built.stocks,
			fitContent,
			preservePriceRange: preservePriceRange && !orientationChanged,
			followLatest,
			title: reversed ? selectedPair?.base.label : selectedPair?.quote.label
		};
	};

	const resetLoadedData = () => {
		histories = null;
		historyError = '';
		comparisonWindow = null;
		mainForwardStop = undefined;
		mainForwardRequest = undefined;
		loader.resetEntries();
		displayedRate = null;
		displayedReversed = reversalOverride === true;
		loadedStart = null;
		loadedEnd = null;
		activeBaseCurrency = '';
		activeQuoteCurrency = '';
		series = null;
	};

	const fetchRange = async (
		start: number,
		end: number,
		options: { fitContent?: boolean; currentRequestVersion: number; initial?: boolean; forward?: boolean; followLatest?: boolean },
		currentSelection?: ChartSelection
	) => {
		const result = await loader.fetchRange(
			realm, league, marketFile, leagueLatest, start, end,
			options,
			{
				onError: (message) => {
					error = message;
				},
				onPublish: ({ baseItem, quoteItem, fitContent }) => {
					if (baseItem) activeBaseCurrency = baseItem;
					if (quoteItem) activeQuoteCurrency = quoteItem;
					rebuildSeriesFromLoadedEntries(fitContent, true, options.followLatest);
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
		drawingPair = null;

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
		const initial = selectingPair && (
			loadedPair?.realm !== realm || loadedPair.league !== league ||
			loadedPair.base !== baseCurrencyKey || loadedPair.quote !== quoteCurrencyKey
		);
		const load = loadData(initial, initialSelection);
		const version = loader.requestVersion;
		await load;
		if (version !== loader.requestVersion) return;
		loadedPair = { realm, league, base: baseCurrencyKey, quote: quoteCurrencyKey };
		drawingPair = loadedPair;
	};

	const selectPair = (pair: MarketPairOption) => {
		if (pair.value === marketFile) return;
		reversalOverride = null;
		overviewOrder = undefined;
		baseCurrencyKey = pair.base.key;
		quoteCurrencyKey = pair.quote.key;
		syncPairSelection();
		void loadDataForSelectedPair();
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
		if (!comparisonWindow || !mainHistory || range === 'all' || comparisons.length === 0 || Array.from(comparisonSources.values()).some((source) => source.loading)) return;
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
		const response = await fetch(marketOptionsPath(requestedLeague));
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
		drawingPair = null;
		overviewOrder = undefined;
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
			const loaded = await fetchRange(previousLatest + 1, latest, { currentRequestVersion: version, followLatest: true });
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

	onMount(() => {
		hydrateSelectionFromUrl();
		urlSyncEnabled = true;
		void loadMarketSelection(league || undefined);

		const stopHourlyRefresh = startHourlyRefresh(() => {
			void refreshMarketData().catch(() => { });
		});

		return () => {
			stopHourlyRefresh();
			optionsRequestVersion++;
			loader.bump();
			for (const source of comparisonSources.values()) source.dispose();
		};
	});

	const onVisibleChange = ({ start, end, panningRight, atRightEdge }: VisibleRange) =>
		void maybeLoadMoreForVisibleRange(start, end, panningRight, atRightEdge);

	const reverseRate = () => {
		reversalOverride = !displayedReversed;
		rebuildSeriesFromLoadedEntries(true, false);
	};

	const changeAutoReverse = (active: boolean) => {
		autoReverseIfQuoteLower = active;
		reversalOverride = null;
		rebuildSeriesFromLoadedEntries(true, false);
	};

	return {
		get realm() { return realm; },
		get league() { return league; },
		get selectedPair() { return selectedPair; },
		get leagueOptions() { return leagueOptions; },
		get loadingOptions() { return loadingOptions; },
		get leagueLatest() { return leagueLatest; },
		get comparisons() { return comparisons; },
		get range() { return range; },
		get barSizeHours() { return barSizeHours; },
		get optionError() { return optionError; },
		get marketFile() { return marketFile; },
		get marketPairs() { return marketPairs; },
		get loading() { return loading; },
		get error() { return error; },
		get series() { return series; },
		get plotComparisons() { return plotComparisons; },
		get drawingPair() { return drawingPair; },
		get displayedRate() { return displayedRate; },
		get displayedReversed() { return displayedReversed; },
		get comparisonOptions() { return comparisonOptions; },
		get comparisonHint() { return comparisonHint; },
		get comparisonRows() { return comparisonRows; },
		get autoReverseIfQuoteLower() { return autoReverseIfQuoteLower; },
		get baseCurrencyKey() { return baseCurrencyKey; },
		get quoteCurrencyKey() { return quoteCurrencyKey; },
		onRealmChange,
		onLeagueChange,
		onRangeChange,
		onBarSizeChange,
		onVisibleChange,
		selectPair,
		changeComparisons,
		loadDataForSelectedPair,
		reverseRate,
		changeAutoReverse
	};
}
