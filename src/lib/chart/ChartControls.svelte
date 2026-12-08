<script lang="ts">
	import { REALM_LABELS, REALMS, type Realm } from '#lib/common/realm.ts';
	import { formatMarketNumber, rateUnit } from '#lib/marketFormat.ts';
	import DataAsOf from '#lib/DataAsOf.svelte';
	import Hint from '#lib/Hint.svelte';
	import MarketHeader from '#lib/MarketHeader.svelte';
	import Sheet from '#lib/Sheet.svelte';
	import SearchCombobox, { type ComboboxOption } from './SearchCombobox.svelte';
	import { BAR_SIZE_OPTIONS, RANGE_OPTIONS, filterLeagueOptions, leagueStaleHint, type RangeValue } from './ranges.ts';
	import IndicatorLegend from './IndicatorLegend.svelte';
	import { INDICATOR_TYPES, type ChartIndicator } from './indicatorSettings';
	import type {
		ChartMode, IndicatorConfig, IndicatorType, LeagueOption, MarketIndicatorConfig, MarketIndicatorType, MarketPairOption
	} from './types.ts';
	import type { Snippet } from 'svelte';

	let {
		comparisonControls, comparisonOptions, comparisonHint, comparisonCount, onaddcomparison,
		realm, league, leagueOptions, leagueLatest, marketsHref, chartHref, range, barSizeHours,
		selectedPair, marketPairs, rate, reversed, bookmarked, loading, loadingOptions, optionError, autoReverse,
		timeZone, timeZoneOptions, chartMode, marketsOpen, mobile, workspace,
		indicatorConfigs, marketIndicatorConfigs,
		onrealmchange, onleaguechange, onretryoptions, onselectpair, onrangechange, onbarsizechange, ontimechange,
		onmodechange, onrefresh, onbookmark, onreverse, onautoreverse, onmarkets, ondrawingtools, onexportdrawings,
		onimportdrawings, onaddindicator, onaddmarketindicator, onconfigureindicator, ontoggleindicator, onremoveindicator
	}: {
		comparisonControls: Snippet;
		comparisonOptions: string[];
		comparisonHint: string;
		comparisonCount: number;
		onaddcomparison: (name: string) => void;
		realm: Realm;
		league: string;
		leagueOptions: LeagueOption[];
		leagueLatest: number | null;
		marketsHref: string;
		chartHref: string;
		range: RangeValue;
		barSizeHours: number;
		selectedPair: MarketPairOption | undefined;
		marketPairs: MarketPairOption[];
		rate: number | null;
		reversed: boolean;
		bookmarked: boolean;
		loading: boolean;
		loadingOptions: boolean;
		optionError: string;
		autoReverse: boolean;
		timeZone: string;
		timeZoneOptions: string[];
		chartMode: ChartMode;
		marketsOpen: boolean;
		mobile: boolean;
		workspace: Snippet<[Snippet, Snippet]>;
		indicatorConfigs: IndicatorConfig[];
		marketIndicatorConfigs: MarketIndicatorConfig[];
		onrealmchange: (realm: Realm) => void;
		onleaguechange: (league: string) => void;
		onretryoptions: () => void;
		onselectpair: (pair: MarketPairOption) => void;
		onrangechange: (range: RangeValue) => void;
		onbarsizechange: (hours: number) => void;
		ontimechange: (zone: string) => void;
		onmodechange: (mode: ChartMode) => void;
		onrefresh: () => void;
		onbookmark: () => void;
		onreverse: () => void;
		onautoreverse: (active: boolean) => void;
		onmarkets: () => void;
		ondrawingtools: () => void;
		onexportdrawings: () => void;
		onimportdrawings: () => void;
		onaddindicator: (type: IndicatorType) => void;
		onaddmarketindicator: (type: MarketIndicatorType) => void;
		onconfigureindicator: (indicator: ChartIndicator) => void;
		ontoggleindicator: (indicator: ChartIndicator) => void;
		onremoveindicator: (indicator: ChartIndicator) => void;
	} = $props();

	let sheet = $state<'compare' | 'indicators' | 'settings' | 'pair' | null>(null);
	let showPastLeagues = $state(false);
	let leagueInput = $state('');
	let pairQuery = $state('');
	let pendingIndicatorType = $state<IndicatorType>('simple-moving-average');
	const closeSheet = () => { sheet = null; };

	$effect(() => { leagueInput = league; });

	const leagueChoices = $derived<ComboboxOption[]>(
		filterLeagueOptions(leagueOptions, leagueInput, league, showPastLeagues).map((option) => {
			const hint = leagueStaleHint(option.latest);
			return { id: option.name, primary: option.name, secondary: hint || undefined, tone: hint ? 'stale' : undefined };
		})
	);
	const pairChoices = $derived.by(() => {
		const terms = pairQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
		return marketPairs.filter((pair) => terms.every((term) => pair.label.toLowerCase().includes(term)))
			.slice(0, 120).map((pair) => ({ id: pair.value, primary: pair.label }));
	});
	const base = $derived(reversed ? selectedPair?.quote.label : selectedPair?.base.label);
	const quote = $derived(reversed ? selectedPair?.base.label : selectedPair?.quote.label);
	const baseIcon = $derived(reversed ? selectedPair?.quote.icon : selectedPair?.base.icon);
	let titleHovered = $state(false);
	let titlePinned = $state(false);
	let titleButton: HTMLButtonElement;
	const titleExpanded = $derived(titleHovered || titlePinned);
	const pairTitle = $derived(base && quote ? `${base} / ${quote}` : 'Chart');
	const rateText = $derived(base && quote && rate != null
		? `1 ${base} = ${formatMarketNumber(rate)} ${rateUnit(quote, rate)}`
		: loading ? 'Loading exchange rate…' : 'Exchange rate unavailable');
	const chooseLeague = (id: string | null) => {
		const selected = id ?? leagueChoices.find((entry) => entry.primary.toLowerCase() === leagueInput.trim().toLowerCase())?.id;
		leagueInput = selected ?? league;
		if (selected && selected !== league) onleaguechange(selected);
	};
	const choosePair = (id: string | null) => {
		const pair = marketPairs.find((entry) => entry.value === id);
		if (!pair) return;
		onselectpair(pair);
		closeSheet();
	};

	const MARKET_DATA_HINT =
		'Stock Range: lowest to highest available stock observed during each completed hour; a wider band means more inventory movement, not a live order book.\n\n' +
		'Stock Activity: that range relative to the hour’s midpoint; higher values mean stock changed more within the hour.\n\n' +
		'Depth Index: log-scaled combined stock. Compare this pair with its own history, not with other pairs.\n\n' +
		'Turnover: traded volume relative to available stock; higher values mean inventory changed hands faster.\n\n' +
		'Stock Imbalance: price-normalized difference between the two currencies’ stock. It is experimental, not a directional signal.\n\n' +
		'All values are historical hourly aggregates and should be read as market-state context, not predictions.';
	const toggleQuickMarketIndicator = (type: 'stock-range' | 'stock-activity') => {
		const indicator = marketIndicatorConfigs.find((entry) => entry.type === type);
		if (indicator) onremoveindicator(indicator);
		else onaddmarketindicator(type);
	};
</script>

<MarketHeader active="chart" {marketsHref} {chartHref}>
	<label class="realm-choice">
		<span class="sr-only">Realm</span>
		<select value={realm} disabled={loadingOptions} onchange={(event) => onrealmchange(event.currentTarget.value as Realm)}>
			{#each REALMS as value (value)}<option {value}>{REALM_LABELS[value]}</option>{/each}
		</select>
	</label>
	<div class="league-choice">
		<label class="sr-only" for="chart-league-input">League</label>
		<SearchCombobox id="chart-league-input" bind:value={leagueInput} disabled={loadingOptions || !leagueOptions.length}
			options={leagueChoices} onchange={chooseLeague} />
	</div>
</MarketHeader>

{#snippet actions()}
	<div class="chart-actions">
		<button type="button" id="chart-markets-toggle" aria-expanded={marketsOpen}
			aria-haspopup={mobile ? 'dialog' : undefined} aria-controls={mobile ? undefined : 'chart-markets'} onclick={onmarkets}>Markets</button>
		<button type="button" aria-haspopup="dialog" onclick={() => { pairQuery = ''; sheet = 'pair'; }} disabled={!marketPairs.length}>Find pair</button>
		<button type="button" aria-haspopup="dialog" onclick={() => { sheet = 'indicators'; }} disabled={!selectedPair || loading}>Indicators</button>
		<button type="button" aria-haspopup="dialog" onclick={() => { sheet = 'settings'; }}>Chart settings</button>
		{#if mobile}<button type="button" aria-haspopup="dialog" onclick={ondrawingtools}>Drawings</button>{/if}
	</div>
{/snippet}

{#snippet chartIdentity()}
	<div class="pair-card" role="group" aria-label="Pair details" class:expanded={titleExpanded}
		onpointerenter={(event) => { if (event.pointerType === 'mouse') titleHovered = true; }}
		onpointerleave={() => { titleHovered = false; }}
		onfocusout={(event) => {
			if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
				if (event.relatedTarget !== titleButton) titlePinned = true;
				return;
			}
			titlePinned = false;
		}}>
		<div class="pair-title-row">
			<h1 id="active-pair-title">
				<button type="button" class="pair-title" bind:this={titleButton}
					aria-expanded={titleExpanded} aria-controls="active-pair-details"
					onclick={() => { titlePinned = !titlePinned; }}
					onkeydown={(event) => {
						if (event.key === 'Escape') { titlePinned = false; titleHovered = false; }
					}}>
					{#if baseIcon}<img src={baseIcon} alt="" width="20" height="20" />{/if}
					{pairTitle}
				</button>
			</h1>
			{#if selectedPair}
				<button type="button" class="bookmark" aria-label={bookmarked ? 'Remove pair bookmark' : 'Bookmark pair'}
					aria-pressed={bookmarked} onclick={onbookmark}>{bookmarked ? '★' : '☆'}</button>
			{/if}
		</div>
		<div class="rate-row" id="active-pair-details" hidden={!titleExpanded}>
			<p id="active-pair-rate">{rateText}</p>
			{#if selectedPair}
				<button type="button" onclick={onreverse} disabled={rate == null} title="Reverse the displayed exchange rate">Reverse</button>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet chartToolbar()}
	<div class="plot-toolbar">
		{#if optionError}
			<div class="option-error" role="alert">{optionError} <button type="button" onclick={onretryoptions}>Retry</button></div>
		{/if}
		<div class="plot-controls">
			<div class="time-controls">
				<label>Range
					<select value={range} disabled={!selectedPair || loading || loadingOptions} onchange={(event) => onrangechange(event.currentTarget.value as RangeValue)}>
						{#each RANGE_OPTIONS as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
					</select>
				</label>
				<label>Bar interval
					<select value={barSizeHours} disabled={!selectedPair} onchange={(event) => onbarsizechange(Number(event.currentTarget.value))}>
						{#each BAR_SIZE_OPTIONS as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
					</select>
				</label>
				<button type="button" aria-haspopup="dialog" onclick={() => { sheet = 'compare'; }}>
					Compare leagues{comparisonCount ? ` (${comparisonCount})` : ''}
				</button>
			</div>
			{#if !mobile}
				<div class="desktop-actions">
					<DataAsOf ts={leagueLatest} />
					{@render actions()}
				</div>
			{/if}
		</div>
	</div>
{/snippet}

<main class="chart-page">
	<div class="workspace">
		{@render workspace(chartToolbar, chartIdentity)}
	</div>
	{#if mobile}
		<div class="mobile-actions">
			{@render actions()}
			<DataAsOf ts={leagueLatest} />
		</div>
	{/if}
</main>

<Sheet open={sheet === 'pair'} title="Find a pair" onclose={closeSheet}>
	<div class="pair-search">
		<label for="chart-pair-search">Search by item or pair name</label>
		<SearchCombobox id="chart-pair-search" clearable bind:value={pairQuery} options={pairChoices} onchange={choosePair} />
	</div>
	{#if pairQuery.trim() && !pairChoices.length}<p role="status">No pairs match this search.</p>{/if}
</Sheet>

<Sheet open={sheet === 'compare'} title="Compare leagues" onclose={closeSheet}>
	<label>Add a league
		<select disabled={!comparisonOptions.length || loadingOptions} value="" aria-describedby={comparisonHint ? 'comparison-hint' : undefined}
			onchange={(event) => {
				const name = event.currentTarget.value;
				if (name) onaddcomparison(name);
				event.currentTarget.value = '';
			}}>
			<option value="">{comparisonOptions.length ? 'Choose a league…' : 'Unavailable'}</option>
			{#each comparisonOptions as name (name)}<option value={name}>{name}</option>{/each}
		</select>
	</label>
	{#if comparisonHint}<p class="note" id="comparison-hint">{comparisonHint}</p>{/if}
	<div class="comparison-list">{@render comparisonControls()}</div>
</Sheet>

<Sheet open={sheet === 'settings'} title="Chart settings" onclose={closeSheet}>
	<div class="settings-grid">
		<label>Timezone
			<select value={timeZone} onchange={(event) => ontimechange(event.currentTarget.value)}>
				{#each timeZoneOptions as zone (zone)}<option value={zone}>{zone}</option>{/each}
			</select>
		</label>
		<label>Chart style
			<select value={chartMode} onchange={(event) => onmodechange(event.currentTarget.value as ChartMode)}>
				<option value="midpoint-range">Midpoint + Range</option>
				<option value="synthetic-candles">Synthetic Candles</option>
				<option value="raw-range-candles">Raw High/Low Candles</option>
			</select>
		</label>
		<label class="checkbox-label">
			<input type="checkbox" checked={autoReverse} onchange={(event) => onautoreverse(event.currentTarget.checked)} />
			Automatically reverse rates below 1
		</label>
		<label class="checkbox-label"><input type="checkbox" bind:checked={showPastLeagues} /> Show past leagues in the league picker</label>
	</div>
	<div class="settings-actions">
		<button type="button" disabled={loading || !selectedPair} onclick={onrefresh}>Refresh chart</button>
		{#if !mobile}
			<button type="button" disabled={loading || !selectedPair} onclick={onimportdrawings}>Import drawings</button>
			<button type="button" disabled={loading || !selectedPair} onclick={onexportdrawings}>Export drawings</button>
		{/if}
	</div>
</Sheet>

<Sheet open={sheet === 'indicators'} title="Indicators" onclose={closeSheet}>
	<div class="indicators">
	<section class="indicator-toolbar market-toolbar">
		<div class="indicator-toolbar-main">
			<div class="toolbar-label-row">
				<h3 class="toolbar-label">Market measures</h3>
				<Hint
					label="How to interpret market data indicators"
					text={MARKET_DATA_HINT}
					width={340}
				/>
			</div>
			<div class="market-quick-actions">
				<button
					type="button"
					class:active={marketIndicatorConfigs.some((entry) => entry.type === 'stock-range')}
					onclick={() => toggleQuickMarketIndicator('stock-range')}>Stock Range</button
				>
				<button
					type="button"
					class:active={marketIndicatorConfigs.some((entry) => entry.type === 'stock-activity')}
					onclick={() => toggleQuickMarketIndicator('stock-activity')}>Stock Activity</button
				>
			</div>
			<div class="market-add-actions">
				<button type="button" onclick={() => onaddmarketindicator('depth-index')}>+ Depth</button>
				<button type="button" onclick={() => onaddmarketindicator('turnover')}>+ Turnover</button>
				<button type="button" onclick={() => onaddmarketindicator('stock-imbalance')}>+ Imbalance*</button>
			</div>
			<p class="draw-help">Market-state measures from hourly stock and volume. * Experimental, not a trading signal.</p>
		</div>

		{#if marketIndicatorConfigs.length > 0}
			<div class="indicator-chip-row">
				{#each marketIndicatorConfigs as indicator (indicator.id)}
					<IndicatorLegend {indicator} onconfigure={() => { closeSheet(); onconfigureindicator(indicator); }}
						ontoggle={() => ontoggleindicator(indicator)} onremove={() => onremoveindicator(indicator)} />
				{/each}
			</div>
		{/if}
	</section>

	<section class="indicator-toolbar">
		<div class="indicator-toolbar-main indicator-toolbar-group">
			<h3 class="toolbar-label">Technical indicators</h3>
			<div class="toolbar-fields indicator-fields">
				<select class="indicator-select" aria-label="Indicator type" bind:value={pendingIndicatorType}>
					{#each INDICATOR_TYPES as item}
						<option value={item.value}>{item.label}</option>
					{/each}
				</select>
				<button type="button" onclick={() => onaddindicator(pendingIndicatorType)}>+ Add</button>
			</div>
		</div>

		{#if indicatorConfigs.length > 0}
			<div class="indicator-chip-row">
				{#each indicatorConfigs as indicator (indicator.id)}
					<IndicatorLegend {indicator} onconfigure={() => { closeSheet(); onconfigureindicator(indicator); }}
						ontoggle={() => ontoggleindicator(indicator)} onremove={() => onremoveindicator(indicator)} />
				{/each}
			</div>
		{/if}
	</section>

	</div>
</Sheet>

<style>
	.realm-choice { flex: none; }
	.league-choice { width: clamp(8rem, 22vw, 16rem); }
	:global(html:has(.chart-page)),
	:global(body:has(.chart-page)) {
		height: 100%;
		overflow: hidden;
	}
	:global(body:has(.chart-page)) {
		display: flex;
		flex-direction: column;
	}
	.chart-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.plot-toolbar { padding: 0.4rem 0.6rem; border-bottom: 1px solid var(--border); background: var(--surface); }
	.time-controls, .chart-actions, .settings-actions, .desktop-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem; min-width: 0; }
	.desktop-actions { gap: 0.55rem 0.8rem; }
	h1 { margin: 0; }
	.pair-title-row { display: flex; align-items: center; gap: 0.35rem; }
	.pair-title-row h1 { min-width: 0; }
	.pair-card { display: flex; flex-direction: row; gap: 0.35rem; min-width: max-content; border: 1px solid transparent; padding: 0.25rem 0.3rem; pointer-events: auto; }
	.pair-card.expanded { border-color: var(--control-border); border-radius: 0.45rem; background: var(--chart-background); }
	.pair-card button { border: 0; }
	.pair-title {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		min-height: 0;
		padding: 0;
		font: 500 1rem/1.2 var(--heading-font);
		background: transparent;
		text-align: left;
		overflow-wrap: anywhere;
	}
	.pair-title:hover:not(:disabled) { background: transparent; }
	.pair-title img { flex: none; object-fit: contain; }
	.bookmark { color: var(--accent); background: transparent; flex: none; min-height: 1.6rem; padding: 0.1rem 0.4rem; font-size: 1.05rem; line-height: 1; }
	.rate-row { display: flex; align-items: center; gap: 0.4rem; }
	.rate-row[hidden] { display: none; }
	.rate-row p { margin: 0; font-size: 0.85rem; font-weight: 650; font-variant-numeric: tabular-nums; }
	.rate-row button { margin-left: 0.1rem; min-height: 1.5rem; padding: 0.1rem 0.35rem; font-size: 0.75rem; }
	.plot-controls { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 0.35rem 0.6rem; }
	.time-controls label { flex-direction: row; align-items: center; }
	.time-controls button, .time-controls select, .chart-actions button { min-height: 1.85rem; padding: 0.2rem 0.45rem; font-size: 0.79rem; }
	.chart-actions button[aria-expanded="true"] { background: var(--accent-surface); color: var(--text); }
	.workspace { flex: 1; min-width: 0; min-height: 0; display: flex; }
	.option-error { color: var(--text); font-size: 0.8rem; margin-bottom: 0.4rem; }
	.settings-grid, .indicators { display: grid; gap: 0.8rem; }
	.settings-actions { margin-top: 0.9rem; }
	label, .pair-search { display: flex; flex-direction: column; gap: 0.25rem; color: var(--muted); font-size: 0.82rem; min-width: 0; }
	label select { max-width: 100%; }
	.checkbox-label { flex-direction: row; align-items: center; }
	.pair-search { padding-bottom: 12rem; }
	.comparison-list { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.5rem; }
	.note { color: var(--muted); font-size: 0.82rem; }
	.indicator-toolbar, .indicator-toolbar-main, .indicator-chip-row { display: grid; gap: 0.42rem; min-width: 0; }
	.indicator-chip-row { gap: 0.2rem; }
	.indicator-toolbar-main { background: var(--surface-raised); border: 1px solid var(--border); padding: 0.5rem; border-radius: 0.45rem; }
	.toolbar-label-row, .toolbar-fields, .market-quick-actions, .market-add-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
	.toolbar-label { margin: 0; font-size: 0.83rem; color: var(--muted); }
	.market-quick-actions button.active { color: var(--accent); }
	@media (max-width: 899px) {
		.league-choice { flex: 1; width: auto; min-width: 0; max-width: 17rem; }
		.chart-page { min-height: 0; }
		.plot-toolbar { padding-inline: var(--page-gutter); }
		.mobile-actions { display: grid; gap: 0.55rem; padding: 0.6rem var(--page-gutter) 0; }
	}
	@media (max-width: 499px) {
		.time-controls { gap: 0.38rem; }
		.time-controls label { flex-direction: column; align-items: flex-start; }
		.time-controls button { align-self: end; }
	}
</style>
