<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { createChartData } from './chartData.svelte.ts';
	import { readSavedOverview } from '#lib/overviewScroll.ts';
	import ChartMarkets from '#lib/chart/markets/ChartMarkets.svelte';
	import PriceChart from '#lib/chart/plot/PriceChart.svelte';
	import { createTimeZoneOptions } from '#lib/chart/constants.ts';
	import {
		isPairBookmarked, readPairBookmarks, togglePairBookmarkList, writePairBookmarks
	} from '#lib/chart/persistence.ts';
	import { createIndicatorLayout } from '#lib/chart/indicators/indicatorLayout.svelte.ts';
	import IndicatorSettings from '#lib/chart/indicators/IndicatorSettings.svelte';
	import type { ChartMode, MarketPairOption, PairBookmark } from '#lib/chart/types.ts';

	import MarketHeader from '#lib/MarketHeader.svelte';
	import DataAsOf from '#lib/DataAsOf.svelte';
	import RangeControl from '#lib/chart/controls/RangeControl.svelte';
	import BarIntervalControl from '#lib/chart/controls/BarIntervalControl.svelte';
	import ChartMenu, { type ChartMenuAction } from '#lib/chart/controls/ChartMenu.svelte';
	import ChartAction from '#lib/chart/controls/ChartAction.svelte';
	import ChartSettings from '#lib/chart/controls/ChartSettings.svelte';
	import PairSearch from '#lib/chart/controls/PairSearch.svelte';
	import ComparisonDialog from '#lib/chart/comparisons/ComparisonDialog.svelte';
	import IndicatorsDialog from '#lib/chart/indicators/IndicatorsDialog.svelte';

	const data = createChartData();
	let sheet = $state<'pair' | 'indicators' | 'settings' | 'comparisons' | null>(null);
	let showPastLeagues = $state(false);
	const closeSheet = () => { sheet = null; };

	const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	let selectedTimeZone = $state(browserTimeZone);
	const indicators = createIndicatorLayout();

	let drawingToolsOpen = $state(false);
	let drawingModalMode = $state<'import' | 'export' | null>(null);
	const closeDrawingData = () => { drawingModalMode = null; };
	const openImportDrawings = () => { drawingModalMode = 'import'; };
	const exportDrawings = () => { drawingModalMode = 'export'; };
	let chartMode = $state<ChartMode>('raw-range-candles');
	let pairBookmarks = $state<PairBookmark[]>([]);

	const MARKET_PANEL_KEY = 'poe-charts.chart-market-panel';
	let overviewOrigin = $state.raw<ReturnType<typeof readSavedOverview>>(null);
	let mobile = $state(false);
	let desktopMarketsOpen = $state(false);
	let mobileMarketsOpen = $state(false);
	const marketsOpen = $derived(mobile ? mobileMarketsOpen : desktopMarketsOpen);
	const defaultMarketsHref = $derived(`/?${new URLSearchParams({ realm: data.realm, league: data.league })}`);
	const marketsHref = $derived(
		overviewOrigin?.input?.realm === data.realm && overviewOrigin.input.league === data.league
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
		void tick().then(() => document.getElementById('chart-markets-toggle')?.focus());
	};

	function openAction(action: ChartMenuAction) {
		if (action === 'markets') setMarketsOpen(!marketsOpen);
		else if (action === 'drawings') drawingToolsOpen = true;
		else sheet = action;
	}

	afterNavigate((navigation) => {
		if (!navigation.shallow && navigation.from?.url.pathname === '/') overviewOrigin = readSavedOverview();
	});

	const TIMEZONE_OPTIONS = createTimeZoneOptions(browserTimeZone);

	const persistPairBookmarks = () => {
		if (typeof window === 'undefined') return;
		writePairBookmarks(window.localStorage, pairBookmarks);
	};

	const togglePairBookmark = () => {
		if (!data.baseCurrencyKey || !data.quoteCurrencyKey) return;
		pairBookmarks = togglePairBookmarkList(pairBookmarks, data.baseCurrencyKey, data.quoteCurrencyKey);
		persistPairBookmarks();
	};

	onMount(() => {
		pairBookmarks = readPairBookmarks(window.localStorage);
		indicators.restore();
		const viewport = window.matchMedia('(max-width: 899px)');
		const setViewport = () => {
			mobile = viewport.matches;
			mobileMarketsOpen = false;
			drawingToolsOpen = false;
		};
		setViewport();
		viewport.addEventListener('change', setViewport);
		try { desktopMarketsOpen = localStorage.getItem(MARKET_PANEL_KEY) === 'true'; } catch { /* Storage is optional. */ }

		return () => viewport.removeEventListener('change', setViewport);
	});

	function selectListedPair(pair: MarketPairOption) {
		data.selectPair(pair);
		if (mobile) closeMarkets();
	}
</script>

<svelte:head>
	<title>{data.selectedPair ? `${data.selectedPair.label}${data.league ? ` · ${data.league}` : ''}` : 'Chart'} | PoE Charts</title>
	<meta name="robots" content="noindex" />
</svelte:head>


<MarketHeader {marketsHref} {chartHref}
	browserEnabled={Boolean(page.data.browserAnalyticsEnabled)}
	context={{ active: 'chart', realm: data.realm, league: data.league, leagues: data.leagueOptions, showPast: showPastLeagues,
		disabled: data.loadingOptions, onrealmchange: data.onRealmChange, onleaguechange: data.onLeagueChange }} />

<main class="chart-page">
	<div class={['chart-layout', { 'with-markets': marketsOpen && !mobile, 'mobile-layout': mobile }]}>
		<div class="plot">
			<div class="plot-toolbar">
				{#if data.optionError}
					<div class="option-error" role="alert">{data.optionError} <ChartAction label="Retry" onclick={() => data.onLeagueChange(data.league)} /></div>
				{/if}
				<div class="plot-controls">
					<div class="time-controls">
						<RangeControl value={data.range} disabled={!data.selectedPair || data.loading || data.loadingOptions} onchange={data.onRangeChange} />
						<BarIntervalControl value={data.barSizeHours} disabled={!data.selectedPair} onchange={data.onBarSizeChange} />
						<ChartAction compact dialog label={data.comparisons.length ? 'Compare leagues (' + data.comparisons.length + ')' : 'Compare leagues'}
							onclick={() => { sheet = 'comparisons'; }} />
					</div>
					{#if !mobile}
						<DataAsOf ts={data.leagueLatest} />
					{/if}
				</div>
			</div>
			<PriceChart loading={data.loading} error={data.error} {mobile} series={data.series} comparisons={data.plotComparisons}
				mode={chartMode} barSizeHours={data.barSizeHours} timeZone={selectedTimeZone} layout={indicators.layout}
				drawingPair={data.drawingPair} {drawingToolsOpen} {drawingModalMode} onclosedrawingdata={closeDrawingData}
				onimportdrawings={openImportDrawings} onexportdrawings={exportDrawings}
				pairDetails={{ selectedPair: data.selectedPair, rate: data.displayedRate, reversed: data.displayedReversed,
					bookmarked: isPairBookmarked(pairBookmarks, data.baseCurrencyKey, data.quoteCurrencyKey) }}
				onbookmark={togglePairBookmark} onreverse={data.reverseRate}
				onclosedrawingtools={() => { drawingToolsOpen = false; }}
				onvisiblechange={data.onVisibleChange}
				onpanesizeschange={indicators.resizePanes}
				onconfigureindicator={indicators.configure} ontoggleindicator={indicators.toggle} onremoveindicator={indicators.remove} />
		</div>
		{#key JSON.stringify([data.realm, data.league, overviewOrigin?.input])}
			<ChartMarkets origin={overviewOrigin?.input} realm={data.realm} league={data.league} latest={data.leagueLatest}
				pairs={data.marketPairs} loadingOptions={data.loadingOptions} bookmarks={pairBookmarks} activePair={data.marketFile}
				open={marketsOpen} {mobile} onclose={closeMarkets} onselect={selectListedPair} />
		{/key}
		<div class="chart-menu-slot">
			{#if mobile}
				<div class="mobile-data"><DataAsOf ts={data.leagueLatest} /></div>
			{/if}
			<ChartMenu {mobile} {marketsOpen} pairDisabled={!data.marketPairs.length || data.loadingOptions}
				indicatorsDisabled={!data.selectedPair || data.loading} onaction={openAction} />
		</div>
	</div>
</main>

<PairSearch open={sheet === 'pair'} marketPairs={data.marketPairs} onselectpair={data.selectPair} onclose={closeSheet} />
<ComparisonDialog open={sheet === 'comparisons'} options={data.comparisonOptions} hint={data.comparisonHint} loading={data.loadingOptions}
	comparisons={data.comparisonRows} onadd={(name) => data.changeComparisons([...data.comparisons, name])}
	onremove={(name) => data.changeComparisons(data.comparisons.filter((other) => other !== name))} onclose={closeSheet} />
<ChartSettings open={sheet === 'settings'} {mobile} disabled={data.loading || !data.selectedPair} timeZone={selectedTimeZone}
	timeZoneOptions={TIMEZONE_OPTIONS} {chartMode} autoReverse={data.autoReverseIfQuoteLower} {showPastLeagues} onclose={closeSheet}
	ontimechange={(zone) => { selectedTimeZone = zone; }} onmodechange={(mode) => { chartMode = mode; }}
	onautoreverse={data.changeAutoReverse} onshowpast={(active) => { showPastLeagues = active; }}
	onrefresh={() => void data.loadDataForSelectedPair(false)} onimportdrawings={openImportDrawings} onexportdrawings={exportDrawings} />
<IndicatorsDialog open={sheet === 'indicators'} indicatorConfigs={indicators.layout.technical} marketIndicatorConfigs={indicators.layout.market}
	onclose={closeSheet} onaddindicator={indicators.addTechnical} onaddmarketindicator={indicators.addMarket} onconfigureindicator={indicators.configure}
	ontoggleindicator={indicators.toggle} onremoveindicator={indicators.remove} />
<IndicatorSettings indicator={indicators.settings} onclose={indicators.closeSettings}
	onchange={indicators.updateSetting} ontypechange={indicators.updateType} />

<style lang="scss">
	.chart-page { flex: 1; min-height: 0; display: flex; flex-direction: column; }
	.chart-layout {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: grid;
		grid-template: "plot menu" minmax(0, 1fr) / minmax(0, 1fr) auto;
		&.with-markets { grid-template: "plot markets menu" minmax(0, 1fr) / minmax(0, 1fr) clamp(15rem, 24vw, 20rem) auto; }
		&.mobile-layout { grid-template: "plot" minmax(0, 1fr) "menu" auto / minmax(0, 1fr); }
	}
	.plot {
		grid-area: plot;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		border: var(--panel-border);
		background: var(--chart-background);
	}
	.plot-toolbar {
		padding: 0.4rem 0.6rem;
		border-bottom: var(--panel-border);
		background: var(--surface);
	}
	.plot-controls { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 0.35rem 0.6rem; }
	.time-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem; min-width: 0; }
	.chart-menu-slot { grid-area: menu; display: grid; grid-template-rows: minmax(0, 1fr); }
	.mobile-layout .chart-menu-slot { grid-template-rows: auto auto; }
	.option-error { color: var(--text); font-size: 0.8rem; margin-bottom: 0.4rem; }
	@media (max-width: 899px) {
		.plot-toolbar { padding-inline: var(--page-gutter); }
		.mobile-data { padding: 0.35rem var(--page-gutter); }
	}
	@media (max-width: 499px) {
		.time-controls { gap: 0.38rem; align-items: end; }
	}
</style>
