<script lang="ts">
	import { onMount } from 'svelte';
	import { REALM_LABELS, REALMS, type Realm } from '$lib/common/realm';
	import DataAsOf from '$lib/DataAsOf.svelte';
	import Hint from '$lib/Hint.svelte';
	import { readOverviewHref } from '$lib/overviewScroll';
	import {
		INDICATOR_SOURCES,
		INDICATOR_TYPES
	} from './constants';
	import { indicatorNeedsComparison, indicatorNeedsLength } from './indicators';
	import {
		getBookmarkedPairsForLeague,
		getFilteredBaseCurrencyOptions,
		getFilteredQuoteCurrencyOptions,
		getReverseQuoteOptionsFromPairs,
		resolveQuoteOptionFromInput as resolveQuoteOption
	} from './pairs';
	import { isPairBookmarked as isPairBookmarkedEntry } from './persistence';
	import {
		BAR_SIZE_OPTIONS,
		RANGE_OPTIONS,
		filterLeagueOptions,
		leagueIsListed,
		leagueStaleHint,
		type RangeValue,
		staleDataMessage
	} from './ranges';
	import SearchCombobox, { type ComboboxOption } from './SearchCombobox.svelte';
	import type {
		ChartMode,
		CurrencyOption,
		IndicatorConfig,
		IndicatorPlacement,
		IndicatorSource,
		IndicatorType,
		LeagueOption,
		MarketIndicatorConfig,
		MarketIndicatorCurrency,
		MarketIndicatorNormalization,
		MarketIndicatorSmoothing,
		MarketIndicatorType,
		MarketPairOption,
		PairBookmark
	} from './types';
	import { resolveCurrencyKeyFromInput } from './utils';

	let overviewHref = $state('/');

	onMount(() => {
		overviewHref = readOverviewHref() ?? '/';
	});

	let {
		realm = $bindable(),
		league = $bindable(),
		leagueInput = $bindable(),
		showStaleLeagues = $bindable(),
		range = $bindable(),
		barSizeHours,
		baseCurrencyKey = $bindable(),
		quoteCurrencyKey = $bindable(),
		baseCurrencyInput = $bindable(),
		quoteCurrencyInput = $bindable(),
		selectedTimeZone = $bindable(),
		chartMode = $bindable(),
		forcePairReverse = $bindable(),
		autoReverseIfQuoteLower = $bindable(),
		pendingIndicatorType = $bindable(),
		pendingIndicatorPlacement = $bindable(),
		indicatorConfigs = $bindable(),
		marketIndicatorConfigs = $bindable(),
		pairBookmarks,
		leagueOptions,
		marketPairs,
		baseCurrencyOptions,
		quoteCurrencyOptions,
		leagueLatest,
		loading,
		loadingOptions,
		optionError,
		autoPairReversed,
		timeZoneOptions,
		onrealmchange,
		onleaguechange,
		onbasechange,
		onquotechange,
		onrangechange,
		onbarsizechange,
		ontimezonechange,
		onchartmodechange,
		onrefresh,
		ontogglebookmark,
		onselectbookmark,
		onvisualizationchange,
		onindicatorschange,
		onmarketindicatorschange,
		onexportdrawings,
		onimportdrawings
	}: {
		realm: Realm;
		league: string;
		leagueInput: string;
		showStaleLeagues: boolean;
		range: RangeValue;
		barSizeHours: number;
		baseCurrencyKey: string;
		quoteCurrencyKey: string;
		baseCurrencyInput: string;
		quoteCurrencyInput: string;
		selectedTimeZone: string;
		chartMode: ChartMode;
		forcePairReverse: boolean;
		autoReverseIfQuoteLower: boolean;
		pendingIndicatorType: IndicatorType;
		pendingIndicatorPlacement: IndicatorPlacement;
		indicatorConfigs: IndicatorConfig[];
		marketIndicatorConfigs: MarketIndicatorConfig[];
		pairBookmarks: PairBookmark[];
		leagueOptions: LeagueOption[];
		marketPairs: MarketPairOption[];
		baseCurrencyOptions: CurrencyOption[];
		quoteCurrencyOptions: CurrencyOption[];
		leagueLatest: number | null;
		loading: boolean;
		loadingOptions: boolean;
		optionError: string;
		autoPairReversed: boolean;
		timeZoneOptions: string[];
		onrealmchange: () => void | Promise<void>;
		onleaguechange: () => void | Promise<void>;
		onbasechange: () => void;
		onquotechange: () => void | Promise<void>;
		onrangechange: (range: RangeValue) => void;
		onbarsizechange: (hours: number) => void;
		ontimezonechange: (timeZone: string) => void;
		onchartmodechange: (mode: ChartMode) => void;
		onrefresh: () => void | Promise<void>;
		ontogglebookmark: () => void;
		onselectbookmark: (pair: MarketPairOption) => void | Promise<void>;
		onvisualizationchange: (next: { forcePairReverse: boolean; autoReverseIfQuoteLower: boolean }) => void;
		onindicatorschange: () => void;
		onmarketindicatorschange: () => void;
		onexportdrawings: () => void;
		onimportdrawings: () => void;
	} = $props();

	let showLeagueOptions = $state(false);
	let showBaseOptions = $state(false);
	let showQuoteOptions = $state(false);

	const overviewLink = $derived.by(() => {
		const url = new URL(overviewHref, 'http://local');
		url.searchParams.set('realm', realm);
		return `${url.pathname}${url.search}`;
	});

	const indicatorLabelByType = new Map(INDICATOR_TYPES.map((entry) => [entry.value, entry.label]));
	const indicatorDisplayName = (type: IndicatorType): string => indicatorLabelByType.get(type) ?? type;
	const marketIndicatorLabels: Record<MarketIndicatorType, string> = {
		'stock-range': 'Stock Range',
		'stock-activity': 'Stock Activity',
		'depth-index': 'Depth Index',
		turnover: 'Turnover',
		'stock-imbalance': 'Stock Imbalance (experimental)'
	};
	const MARKET_DATA_HINT =
		'Stock Range: lowest to highest available stock observed during each completed hour; a wider band means more inventory movement, not a live order book.\n\n' +
		'Stock Activity: that range relative to the hour’s midpoint; higher values mean stock changed more within the hour.\n\n' +
		'Depth Index: log-scaled combined stock. Compare this pair with its own history, not with other pairs.\n\n' +
		'Turnover: traded volume relative to available stock; higher values mean inventory changed hands faster.\n\n' +
		'Stock Imbalance: price-normalized difference between the two currencies’ stock. It is experimental, not a directional signal.\n\n' +
		'All values are historical hourly aggregates and should be read as market-state context, not predictions.';

	const filteredLeagues = $derived(filterLeagueOptions(leagueOptions, leagueInput, league, showStaleLeagues));
	const leagueChoices = $derived<ComboboxOption[]>(
		filteredLeagues.map((option) => {
			const hint = leagueStaleHint(option.latest);
			return {
				id: option.name,
				primary: option.name,
				secondary: hint || undefined,
				tone: hint ? 'stale' : undefined
			};
		})
	);
	const filteredBase = $derived(
		getFilteredBaseCurrencyOptions(baseCurrencyInput, baseCurrencyOptions, marketPairs)
	);
	const baseChoices = $derived<ComboboxOption[]>(
		filteredBase.map((option) => ({
			id: option.option.key,
			primary: option.option.label,
			secondary: option.reverseQuoteLabel
				? `${option.option.key} · reverse match: ${option.reverseQuoteLabel}`
				: option.option.key,
			tone: 'muted'
		}))
	);
	const filteredQuote = $derived(
		getFilteredQuoteCurrencyOptions(quoteCurrencyInput, quoteCurrencyOptions, marketPairs, baseCurrencyKey)
	);
	const quoteChoices = $derived<ComboboxOption[]>(
		filteredQuote.map((option) => ({
			id: option.option.key,
			primary: option.option.label,
			secondary: option.reverseMatch ? `${option.option.key} · reverse pair` : option.option.key,
			tone: 'muted'
		}))
	);
	const bookmarkedPairs = $derived(getBookmarkedPairsForLeague(pairBookmarks, marketPairs));
	const pairBookmarked = $derived(isPairBookmarkedEntry(pairBookmarks, baseCurrencyKey, quoteCurrencyKey));
	const staleWarning = $derived(staleDataMessage(leagueLatest, selectedTimeZone));
	const quoteMenuDisabled = $derived(
		loadingOptions ||
			(quoteCurrencyOptions.length === 0 &&
				getReverseQuoteOptionsFromPairs(marketPairs, baseCurrencyKey).length === 0)
	);

	const syncInputs = () => {
		const selectedBase = baseCurrencyOptions.find((entry) => entry.key === baseCurrencyKey);
		const selectedQuote = quoteCurrencyOptions.find((entry) => entry.key === quoteCurrencyKey);
		baseCurrencyInput = selectedBase ? selectedBase.label : baseCurrencyKey;
		quoteCurrencyInput = selectedQuote ? selectedQuote.label : quoteCurrencyKey;
		leagueInput = league;
	};

	const selectLeague = async (value: string) => {
		league = value;
		leagueInput = value;
		showLeagueOptions = false;
		await onleaguechange();
	};

	const onLeagueInputChange = async () => {
		const normalized = leagueInput.trim();
		if (!normalized) {
			leagueInput = league;
			showLeagueOptions = false;
			return;
		}

		const matched = leagueOptions.find((entry) => entry.name.toLowerCase() === normalized.toLowerCase());
		if (!matched || !leagueIsListed(leagueOptions, matched.name, showStaleLeagues)) {
			leagueInput = league;
			showLeagueOptions = false;
			return;
		}

		await selectLeague(matched.name);
	};

	const onLeagueInputKeyDown = async (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			if (filteredLeagues.length > 0) {
				await selectLeague(filteredLeagues[0].name);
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

	const selectBase = (id: string) => {
		const option = filteredBase.find((entry) => entry.option.key === id);
		if (!option) return;
		baseCurrencyKey = option.option.key;
		baseCurrencyInput = option.option.label;
		showBaseOptions = false;
		onbasechange();
	};

	const onBaseCurrencyInputChange = () => {
		const resolvedKey = resolveCurrencyKeyFromInput(baseCurrencyInput, baseCurrencyOptions);
		if (!resolvedKey) {
			syncInputs();
			return;
		}

		baseCurrencyKey = resolvedKey;
		showBaseOptions = false;
		onbasechange();
	};

	const onBaseCurrencyInputKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			if (filteredBase.length > 0) {
				selectBase(filteredBase[0].option.key);
				return;
			}
			onBaseCurrencyInputChange();
			return;
		}

		if (event.key === 'Escape') {
			showBaseOptions = false;
			syncInputs();
		}
	};

	const selectQuote = (id: string) => {
		const option = filteredQuote.find((entry) => entry.option.key === id);
		if (!option) return;
		if (option.reverseMatch) {
			const currentBaseKey = baseCurrencyKey;
			baseCurrencyKey = option.option.key;
			quoteCurrencyKey = currentBaseKey;
		} else {
			quoteCurrencyKey = option.option.key;
		}
		quoteCurrencyInput = option.option.label;
		showQuoteOptions = false;
		void onquotechange();
	};

	const onQuoteCurrencyInputChange = () => {
		const resolvedOption = resolveQuoteOption(quoteCurrencyInput, filteredQuote);
		if (!resolvedOption) {
			syncInputs();
			return;
		}
		selectQuote(resolvedOption.option.key);
	};

	const onQuoteCurrencyInputKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			if (filteredQuote.length > 0) {
				selectQuote(filteredQuote[0].option.key);
				return;
			}
			onQuoteCurrencyInputChange();
			return;
		}

		if (event.key === 'Escape') {
			showQuoteOptions = false;
			syncInputs();
		}
	};

	const onBarSizeChange = (event: Event) => {
		const next = Number((event.currentTarget as HTMLSelectElement).value);
		if (!Number.isFinite(next) || next === barSizeHours) return;
		onbarsizechange(next);
	};

	const addIndicator = () => {
		const needsLength = indicatorNeedsLength(pendingIndicatorType);
		const indicator: IndicatorConfig = {
			id: indicatorConfigs.reduce((maxId, entry) => Math.max(maxId, entry.id), 0) + 1,
			type: pendingIndicatorType,
			placement: pendingIndicatorPlacement,
			source: 'close',
			compareSource: 'volume',
			length: needsLength ? 20 : 1
		};
		indicatorConfigs = [...indicatorConfigs, indicator];
		onindicatorschange();
	};

	const removeIndicator = (indicatorId: number) => {
		indicatorConfigs = indicatorConfigs.filter((entry) => entry.id !== indicatorId);
		onindicatorschange();
	};

	const updateIndicator = (indicatorId: number, patch: Partial<IndicatorConfig>) => {
		indicatorConfigs = indicatorConfigs.map((entry) => {
			if (entry.id !== indicatorId) return entry;
			const next = { ...entry, ...patch };
			if (!indicatorNeedsLength(next.type)) next.length = 1;
			return next;
		});
		onindicatorschange();
	};

	const addMarketIndicator = (type: MarketIndicatorType) => {
		const indicator: MarketIndicatorConfig = {
			id: marketIndicatorConfigs.reduce((maxId, entry) => Math.max(maxId, entry.id), 0) + 1,
			type,
			currency: type === 'depth-index' || type === 'stock-imbalance' ? 'both' : 'base',
			normalization: 'raw',
			smoothing: 'none',
			length: 24,
			compareVolume: false
		};
		marketIndicatorConfigs = [...marketIndicatorConfigs, indicator];
		onmarketindicatorschange();
	};

	const toggleQuickMarketIndicator = (type: 'stock-range' | 'stock-activity') => {
		if (marketIndicatorConfigs.some((entry) => entry.type === type)) {
			marketIndicatorConfigs = marketIndicatorConfigs.filter((entry) => entry.type !== type);
			onmarketindicatorschange();
			return;
		}
		addMarketIndicator(type);
	};

	const updateMarketIndicator = (id: number, patch: Partial<MarketIndicatorConfig>) => {
		marketIndicatorConfigs = marketIndicatorConfigs.map((entry) =>
			entry.id === id ? { ...entry, ...patch } : entry
		);
		onmarketindicatorschange();
	};

	const removeMarketIndicator = (id: number) => {
		marketIndicatorConfigs = marketIndicatorConfigs.filter((entry) => entry.id !== id);
		onmarketindicatorschange();
	};
</script>

<aside class="control-panel">
	<header class="panel-header">
		<div class="panel-header-top">
			<h1>POE Currency Chart</h1>
			<a class="panel-link" href={overviewLink}>Overview</a>
		</div>
		<p>Local market files with live indicators and drawing tools.</p>
	</header>

	<div class="panel-body">
	<form
		class="controls"
		onsubmit={(event) => {
			event.preventDefault();
			void onrefresh();
		}}
	>
		<label>
			Realm
			<select bind:value={realm} disabled={loadingOptions} onchange={() => void onrealmchange()}>
				{#each REALMS as value (value)}
					<option {value}>{REALM_LABELS[value]}</option>
				{/each}
			</select>
		</label>

		<label>
			League
			<SearchCombobox
				bind:value={leagueInput}
				bind:open={showLeagueOptions}
				disabled={loadingOptions}
				options={leagueChoices}
				onchange={() => void onLeagueInputChange()}
				onkeydown={(event) => void onLeagueInputKeyDown(event)}
				onpick={(id) => void selectLeague(id)}
			/>
		</label>

		<label class="checkbox-label">
			<input type="checkbox" bind:checked={showStaleLeagues} />
			Show past leagues
		</label>

		{#if staleWarning}
			<p class="stale-warning">{staleWarning}</p>
		{/if}

		<label>
			Date range
			<select
				bind:value={range}
				onchange={(event) => {
					const next = (event.currentTarget as HTMLSelectElement).value as RangeValue;
					range = next;
					onrangechange(next);
				}}
				disabled={loading || loadingOptions}
			>
				{#each RANGE_OPTIONS as option}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
		</label>

		<label>
			Bars
			<select value={barSizeHours} onchange={onBarSizeChange}>
				{#each BAR_SIZE_OPTIONS as option}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
		</label>

		<label>
			<span class="field-label-row">
				<span>Base Currency</span>
				<button
					type="button"
					class="bookmark-toggle"
					onclick={() => ontogglebookmark()}
					aria-pressed={pairBookmarked}
					title={pairBookmarked ? 'Remove pair bookmark' : 'Bookmark base/quote pair'}
				>
					{pairBookmarked ? '★' : '☆'}
				</button>
			</span>
			<SearchCombobox
				bind:value={baseCurrencyInput}
				bind:open={showBaseOptions}
				disabled={loadingOptions || baseCurrencyOptions.length === 0}
				options={baseChoices}
				onchange={() => onBaseCurrencyInputChange()}
				onkeydown={onBaseCurrencyInputKeyDown}
				onpick={selectBase}
			/>
		</label>

		<label>
			<span class="field-label-row">
				<span>Quote Currency</span>
				<button
					type="button"
					class="bookmark-toggle"
					onclick={() => ontogglebookmark()}
					aria-pressed={pairBookmarked}
					title={pairBookmarked ? 'Remove pair bookmark' : 'Bookmark base/quote pair'}
				>
					{pairBookmarked ? '★' : '☆'}
				</button>
			</span>
			<SearchCombobox
				bind:value={quoteCurrencyInput}
				bind:open={showQuoteOptions}
				disabled={quoteMenuDisabled}
				options={quoteChoices}
				onchange={() => onQuoteCurrencyInputChange()}
				onkeydown={onQuoteCurrencyInputKeyDown}
				onpick={selectQuote}
			/>
		</label>

		<label>
			Timezone
			<select
				bind:value={selectedTimeZone}
				onchange={(event) => {
					const next = (event.currentTarget as HTMLSelectElement).value;
					selectedTimeZone = next;
					ontimezonechange(next);
				}}
			>
				{#each timeZoneOptions as zone}
					<option value={zone}>{zone}</option>
				{/each}
			</select>
		</label>

		<label>
			Chart Style
			<select
				bind:value={chartMode}
				onchange={(event) => {
					const next = (event.currentTarget as HTMLSelectElement).value as ChartMode;
					chartMode = next;
					onchartmodechange(next);
				}}
			>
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
					{#if bookmarkedPairs.length === 0}
						<span class="bookmark-empty">No bookmarked pairs in this league</span>
					{/if}
					{#each bookmarkedPairs as pair}
						<button type="button" class="bookmark-chip" onclick={() => void onselectbookmark(pair)}>
							{pair.base.label} / {pair.quote.label}
						</button>
					{/each}
				</div>
			</div>
		</div>
	{/if}

	<div class="viz-options">
		<label class="checkbox-label">
			<input
				type="checkbox"
				bind:checked={forcePairReverse}
				onchange={(event) => {
					forcePairReverse = (event.currentTarget as HTMLInputElement).checked;
					onvisualizationchange({
						forcePairReverse,
						autoReverseIfQuoteLower
					});
				}}
			/>
			Reverse base/quote
		</label>
		<label class="checkbox-label">
			<input
				type="checkbox"
				bind:checked={autoReverseIfQuoteLower}
				onchange={(event) => {
					autoReverseIfQuoteLower = (event.currentTarget as HTMLInputElement).checked;
					onvisualizationchange({
						forcePairReverse,
						autoReverseIfQuoteLower
					});
				}}
			/>
			Auto reverse
		</label>
		{#if autoPairReversed}
			<span class="viz-note">Auto reverse active</span>
		{/if}
	</div>

	<section class="indicator-toolbar market-toolbar">
		<div class="indicator-toolbar-main">
			<div class="toolbar-label-row">
				<span class="toolbar-label">Market data</span>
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
				<button type="button" onclick={() => addMarketIndicator('depth-index')}>+ Depth</button>
				<button type="button" onclick={() => addMarketIndicator('turnover')}>+ Turnover</button>
				<button type="button" onclick={() => addMarketIndicator('stock-imbalance')}>+ Imbalance*</button>
			</div>
			<p class="draw-help">Market-state measures from hourly stock and volume. * Experimental, not a trading signal.</p>
		</div>

		{#if marketIndicatorConfigs.length > 0}
			<div class="indicator-chip-row">
				{#each marketIndicatorConfigs as indicator (indicator.id)}
					<div class="indicator-chip">
						<details>
							<summary>{marketIndicatorLabels[indicator.type]}</summary>
							<div class="indicator-settings-grid">
								{#if indicator.type !== 'depth-index' && indicator.type !== 'stock-imbalance'}
									<label>
										Currency
										<select
											value={indicator.currency}
											onchange={(event) =>
												updateMarketIndicator(indicator.id, {
													currency: (event.currentTarget as HTMLSelectElement)
														.value as MarketIndicatorCurrency
												})}
										>
											<option value="base">Base</option>
											<option value="quote">Quote</option>
											<option value="both">Both</option>
										</select>
									</label>
								{/if}
								{#if indicator.type === 'depth-index'}
									<label>
										Normalization
										<select
											value={indicator.normalization}
											onchange={(event) =>
												updateMarketIndicator(indicator.id, {
													normalization: (event.currentTarget as HTMLSelectElement)
														.value as MarketIndicatorNormalization
												})}
										>
											<option value="raw">Pair-relative level</option>
											<option value="rolling-z-score">Robust rolling z-score</option>
										</select>
									</label>
								{/if}
								{#if indicator.type !== 'stock-range'}
									<label>
										Smoothing
										<select
											value={indicator.smoothing}
											onchange={(event) =>
												updateMarketIndicator(indicator.id, {
													smoothing: (event.currentTarget as HTMLSelectElement)
														.value as MarketIndicatorSmoothing
												})}
										>
											<option value="none">None</option>
											<option value="rolling-median">Rolling median</option>
										</select>
									</label>
									<label>
										Window
										<input
											type="number"
											min="2"
											max="500"
											value={indicator.length}
											onchange={(event) =>
												updateMarketIndicator(indicator.id, {
													length: Math.max(
														2,
														Math.floor(Number((event.currentTarget as HTMLInputElement).value) || 24)
													)
												})}
										/>
									</label>
								{/if}
								{#if indicator.type === 'stock-activity'}
									<label class="checkbox-label">
										<input
											type="checkbox"
											checked={indicator.compareVolume}
											onchange={(event) =>
												updateMarketIndicator(indicator.id, {
													compareVolume: (event.currentTarget as HTMLInputElement).checked
												})}
										/>
										Normalized volume
									</label>
								{/if}
							</div>
						</details>
						<button type="button" class="chip-remove" onclick={() => removeMarketIndicator(indicator.id)}>x</button>
					</div>
				{/each}
			</div>
		{/if}
	</section>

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
			<span class="toolbar-label">Drawings</span>
			<div class="toolbar-fields draw-fields">
				<button type="button" class="indicator-add-button" onclick={() => onexportdrawings()}>Export</button>
				<button type="button" class="indicator-add-button" onclick={() => onimportdrawings()}>Import</button>
			</div>
			<p class="draw-help">Tools sit on the chart. Esc cancels a placement, Del removes the selection.</p>
		</div>

		{#if indicatorConfigs.length > 0}
			<div class="indicator-chip-row">
				{#each indicatorConfigs as indicator (indicator.id)}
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
													length: Math.max(
														1,
														Math.floor(Number((event.currentTarget as HTMLInputElement).value) || 1)
													)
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
	</div>

	<div class="panel-freshness">
		<DataAsOf ts={leagueLatest} />
	</div>
</aside>

<style>
	.control-panel {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		height: 100%;
		min-height: 0;
		overflow: hidden;
		padding: 0.65rem;
		box-sizing: border-box;
		border-radius: 0.72rem;
		border: 1px solid #21304e;
		background: linear-gradient(165deg, rgba(10, 20, 38, 0.96), rgba(7, 15, 30, 0.95));
	}

	.panel-body {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.panel-header-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.panel-header h1 {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.02em;
	}

	.panel-link {
		color: #7dd3fc;
		font-size: 0.78rem;
		font-weight: 600;
		text-decoration: none;
	}

	.panel-link:hover {
		text-decoration: underline;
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

	.market-toolbar {
		padding-top: 0.1rem;
	}

	.market-quick-actions,
	.market-add-actions {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.34rem;
	}

	.market-add-actions {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	.market-quick-actions button,
	.market-add-actions button {
		padding: 0.32rem 0.3rem;
		font-size: 0.7rem;
		background: #164e63;
		border: 1px solid #0e7490;
	}

	.market-quick-actions button.active {
		background: #0284c7;
		border-color: #38bdf8;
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

	.toolbar-label-row {
		display: flex;
		align-items: center;
		gap: 0.3rem;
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
		grid-template-columns: repeat(2, minmax(0, 1fr));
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

	.panel-freshness {
		flex: none;
		padding-top: 0.15rem;
	}

	.stale-warning {
		margin: 0;
		padding: 0.38rem 0.46rem;
		border: 1px solid #a16207;
		border-radius: 0.42rem;
		background: rgba(120, 53, 15, 0.45);
		color: #fde68a;
		font-size: 0.75rem;
		line-height: 1.35;
		letter-spacing: 0;
		text-transform: none;
	}

	.error {
		color: #fca5a5;
	}

	@media (max-width: 1080px) {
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

		.indicator-select,
		.indicator-placement,
		.indicator-add-button {
			width: 100%;
			max-width: none;
		}
	}

	@media (max-width: 560px) {
		.indicator-settings-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
