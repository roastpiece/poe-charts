<script lang="ts">
	import { afterNavigate, beforeNavigate, goto, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { REALM_LABELS, REALMS } from '#lib/common/realm.ts';
	import { trackPageView } from '#lib/analytics/siteViews.ts';
	import DataAsOf from '#lib/DataAsOf.svelte';
	import Hint from '#lib/Hint.svelte';
	import MarketFooter from '#lib/MarketFooter.svelte';
	import MarketHeader from '#lib/MarketHeader.svelte';
	import Sheet from '#lib/Sheet.svelte';
	import Sparkline from '#lib/chart/Sparkline.svelte';
	import SearchCombobox, { type ComboboxOption } from '#lib/chart/SearchCombobox.svelte';
	import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
	import { formatMarketChange, formatMarketNumber, formatOverviewPrice, formatVolume, rateUnit } from '#lib/marketFormat.ts';
	import { overviewCacheKey, withOverviewRefreshResult, writeOverviewCache } from '#lib/overviewClientCache.ts';
	import { readOverviewInput } from '#lib/overviewPage.ts';
	import { getOverview } from '#lib/overview.remote.ts';
	import { readOverviewScroll, saveOverviewScroll } from '#lib/overviewScroll.ts';
	import { onMount, tick } from 'svelte';

	let { data } = $props();
	let filtersForm: HTMLFormElement;
	let filtersOpen = $state(false);
	let itemInput = $state('');
	let selectedItem = $state('');
	let draftCategory = $state('');
	let draftSort = $state('divine');
	let refreshFailed = $state(false);
	let refreshing = $state(false);
	let showTrends = $state(false);

	const sortLabels = { divine: 'Value traded', base: 'Base traded', quote: 'Quote traded' } as const;
	const selectedItemLabel = $derived(data.items.find((item) => item.id === data.item)?.label ?? '');
	const itemChoices = $derived<ComboboxOption[]>(
		data.items.filter((item) => item.label.toLowerCase().includes(itemInput.trim().toLowerCase()))
			.slice(0, 120).map((item) => ({ id: item.id, primary: item.label }))
	);
	const pageCount = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)));
	const rangeStart = $derived(data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1);
	const rangeEnd = $derived(Math.min(data.page * data.pageSize, data.total));
	const loading = $derived(navigating.to != null || refreshing);
	const chartHref = $derived(`/chart?${new URLSearchParams({ realm: data.realm, league: data.league })}`);

	$effect(() => {
		selectedItem = data.item;
		itemInput = selectedItemLabel;
		draftCategory = data.category;
		draftSort = data.sort;
		refreshFailed = false;
	});

	const refreshOverview = async () => {
		const input = readOverviewInput(page.url);
		const key = overviewCacheKey(input);
		const overview = getOverview(input);
		refreshing = true;
		try {
			await overview.refresh();
			const refreshed = await overview;
			writeOverviewCache(key, refreshed);
			if (overviewCacheKey(readOverviewInput(page.url)) === key) {
				await withOverviewRefreshResult(key, refreshed, () => invalidate('market:overview'));
				refreshFailed = false;
			}
		} catch {
			if (overviewCacheKey(readOverviewInput(page.url)) === key) refreshFailed = true;
		} finally {
			refreshing = false;
		}
	};

	onMount(() => {
		const viewport = matchMedia('(min-width: 800px)');
		const updateTrends = () => { showTrends = viewport.matches; };
		updateTrends();
		viewport.addEventListener('change', updateTrends);
		const stopRefresh = startHourlyRefresh(() => { void refreshOverview(); });
		return () => {
			viewport.removeEventListener('change', updateTrends);
			stopRefresh();
		};
	});

	const submitFilters = async () => {
		await tick();
		filtersForm.requestSubmit();
	};

	const onItemChange = (id: string | null) => {
		const exact = data.items.find((item) => item.label.toLowerCase() === itemInput.trim().toLowerCase());
		if (id || exact) {
			selectedItem = id ?? exact?.id ?? '';
			itemInput = data.items.find((item) => item.id === selectedItem)?.label ?? '';
			void submitFilters();
		} else if (!itemInput.trim()) {
			clearItem();
		}
	};

	const clearItem = () => {
		itemInput = '';
		if (!selectedItem) return;
		selectedItem = '';
		void submitFilters();
	};

	const changeRealm = (event: Event) => {
		const realm = (event.currentTarget as HTMLSelectElement).value;
		void goto(`/?${new URLSearchParams({ realm, sort: data.sort })}`);
	};

	const hrefWithPage = (pageNumber: number): string => {
		const params = new URLSearchParams(page.url.search);
		if (pageNumber <= 1) params.delete('page');
		else params.set('page', String(pageNumber));
		return params.size ? `/?${params}` : '/';
	};

	beforeNavigate((navigation) => {
		if (navigation.shallow || navigation.to?.url.pathname !== '/chart') return;
		const input = { ...readOverviewInput(page.url), realm: data.realm, league: data.league };
		saveOverviewScroll(`${page.url.pathname}${page.url.search}`, window.scrollY, input);
		if (!data.marketLoadError) writeOverviewCache(overviewCacheKey(input), data);
	});

	afterNavigate((navigation) => {
		if (navigation.shallow) return;
		if (!navigation.from || navigation.from.url.pathname === '/chart') {
			trackPageView(data.browserAnalyticsEnabled, { path: '/', realm: data.realm, league: data.league });
		}
		if (navigation.from?.url.pathname === '/chart') {
			const top = readOverviewScroll(`${page.url.pathname}${page.url.search}`);
			if (top != null) window.scrollTo(0, top);
		}
	});
</script>

<svelte:head>
	<title>{data.league ? `${data.league} Markets` : 'Markets'} | PoE Charts</title>
</svelte:head>

<MarketHeader active="markets" marketsHref={page.url.pathname + page.url.search} {chartHref}>
	<label class="realm-choice">
		<span class="sr-only">Realm</span>
		<select form="overview-filters" name="realm" value={data.realm} disabled={loading} onchange={changeRealm}>
			{#each REALMS as realm (realm)}
				<option value={realm} selected={realm === data.realm}>{REALM_LABELS[realm]}</option>
			{/each}
		</select>
	</label>
	<label class="league-choice">
		<span class="sr-only">League</span>
		<select form="overview-filters" name="league" value={data.league} disabled={loading} onchange={() => void submitFilters()}>
			{#if !data.league}<option value="">No leagues</option>{/if}
			{#each data.leagues as league (league)}
				<option value={league} selected={league === data.league}>{league}</option>
			{/each}
		</select>
	</label>
</MarketHeader>

{#snippet unavailable(label: string)}
	<span title={label}><span aria-hidden="true">—</span><span class="sr-only">{label}</span></span>
{/snippet}

{#snippet filterFields(mobile: boolean)}
	<label>
		Base category
		<select bind:value={draftCategory} disabled={loading || !!selectedItem} onchange={() => { if (!mobile) void submitFilters(); }}>
			<option value="">All categories</option>
			{#each data.categories as category (category)}
				<option value={category}>{category}</option>
			{/each}
		</select>
	</label>
	<label>
		Sort
		<select bind:value={draftSort} disabled={loading} onchange={() => { if (!mobile) void submitFilters(); }}>
			{#each Object.entries(sortLabels) as [id, label] (id)}
				<option value={id}>{label}</option>
			{/each}
		</select>
	</label>
{/snippet}

<main class="markets-page">
	<div class="page-title">
		<h1>Markets</h1>
		<DataAsOf ts={data.latestTs} />
	</div>

	<form id="overview-filters" method="GET" bind:this={filtersForm} onsubmit={() => { filtersOpen = false; }}>
		<input type="hidden" name="item" value={selectedItem} />
		<input type="hidden" name="category" value={draftCategory} />
		<input type="hidden" name="sort" value={draftSort} />
		<div class="item-filter">
			<label for="overview-search">Search items</label>
			<SearchCombobox
				id="overview-search"
				clearable
				onclear={clearItem}
				bind:value={itemInput}
				disabled={loading || data.items.length === 0}
				options={itemChoices}
				onchange={onItemChange}
			/>
		</div>
		<div class="desktop-filters">{@render filterFields(false)}</div>
		<button type="button" class="filters-button" aria-haspopup="dialog" aria-expanded={filtersOpen}
			onclick={() => {
				draftCategory = data.category;
				draftSort = data.sort;
				filtersOpen = true;
			}}>
			Filters <span>{data.item ? 'Category paused' : data.category || 'All categories'} · {sortLabels[data.sort]}</span>
		</button>
	</form>
	<Sheet open={filtersOpen} title="Market filters" onclose={() => { filtersOpen = false; }}>
		<div class="sheet-fields">{@render filterFields(true)}</div>
		{#if data.item}<p class="filter-note">Item search includes every base category. Clear the search to use the category filter.</p>{/if}
		<button type="submit" form="overview-filters" class="apply">Apply filters</button>
	</Sheet>

	<div class="results-meta">
		{#if data.item}
			<span>Showing pairs with <strong>{selectedItemLabel}</strong> · All base categories</span>
		{:else}
			<span>Trading activity over the last 24 hours</span>
		{/if}
		{#if data.item}
			<Hint label="Base category paused" text="Clear item search to use the base category filter." />
		{/if}
		{#if loading}<span class="loading" role="status">Loading markets…</span>{/if}
	</div>
	{#if itemInput.trim() && itemChoices.length === 0 && !loading}
		<p class="status" role="status">No items match “{itemInput.trim()}”.</p>
	{/if}
	{#if refreshFailed || data.marketLoadError}
		<div class="status" role="alert">
			{refreshFailed && !data.marketLoadError ? 'Could not refresh markets. Showing the last loaded data.' : 'Could not load markets.'}
			<button type="button" onclick={() => void refreshOverview()}>Retry</button>
		</div>
	{/if}

	<div class="results" aria-busy={loading}>
		{#if data.pairs.length === 0}
			{#if !data.marketLoadError && !loading}
				<p class="status">{data.item ? 'No pairs traded for this item in this period.' : 'No pairs traded in this period.'}</p>
			{/if}
		{:else}
			<!-- svelte-ignore a11y_no_redundant_roles (mobile CSS changes the native table display) -->
			<table role="table" aria-label="Markets over the last 24 hours">
				<!-- svelte-ignore a11y_no_redundant_roles (preserve the mobile table structure) -->
				<thead role="rowgroup">
					<!-- svelte-ignore a11y_no_redundant_roles (preserve the mobile table structure) -->
					<tr role="row">
						<th role="columnheader" scope="col">Pair</th>
						<th role="columnheader" scope="col">Price</th>
						<th role="columnheader" scope="col">24h change</th>
						<th role="columnheader" scope="col">24h trend</th>
						<th role="columnheader" scope="col" aria-sort={data.sort === 'base' ? 'descending' : undefined}>Base traded</th>
						<th role="columnheader" scope="col" aria-sort={data.sort === 'divine' ? 'descending' : undefined}>
							Value traded (divine)
							<Hint label="Divine-equivalent value" text="Trading activity valued in Divine Orbs. Chaos-quoted pairs use the amount of Chaos traded. Other pairs use base quantity and available exchange rates." />
						</th>
					</tr>
				</thead>
				<!-- svelte-ignore a11y_no_redundant_roles (preserve the mobile table structure) -->
				<tbody role="rowgroup">
					{#each data.pairs as pair (pair.href)}
						{@const price = pair.points.findLast((point) => point.value != null)?.value}
						<!-- svelte-ignore a11y_no_redundant_roles (mobile rows use CSS grid) -->
						<tr role="row">
							<td class="pair" role="cell">
								<a href={pair.href}>
									{#if pair.baseIcon}<img src={pair.baseIcon} alt="" width="26" height="26" />{/if}
									<span>{pair.label}</span>
								</a>
							</td>
							<td class="price" role="cell">
								{#if price != null}
									<span class="sr-only">Price, </span><strong>{formatOverviewPrice(price)}</strong>
									{#if pair.quoteIcon}
										<img class="unit-icon" src={pair.quoteIcon} alt={rateUnit(pair.quoteLabel, price)} title={pair.quoteLabel} width="19" height="19" />
									{:else}
										<span class="sr-only">{rateUnit(pair.quoteLabel, price)}</span>
									{/if}
									<span class="sr-only"> per {pair.baseLabel}</span>
								{:else}
									{@render unavailable('Price unavailable')}
								{/if}
							</td>
							<td class="change" role="cell">
								{#if pair.changePercent != null}
									<span class:up={pair.changePercent > 0} class:down={pair.changePercent < 0}>
										<span class="sr-only">24-hour change, </span>{formatMarketChange(pair.changePercent)}
									</span>
								{:else}
									{@render unavailable('24-hour change unavailable')}
								{/if}
							</td>
							<td class="trend" role="cell">
								{#if showTrends && pair.changePercent != null}
									{#key JSON.stringify(pair.points)}
										<Sparkline points={pair.points} change={pair.changePercent} />
									{/key}
								{:else}
									{@render unavailable('Trend unavailable')}
								{/if}
							</td>
							<td class="base" role="cell">
								<span class="mobile-label">Base traded</span>
								<strong>{formatMarketNumber(pair.baseVolume)}</strong>
								{#if pair.baseIcon}
									<img class="unit-icon" src={pair.baseIcon} alt={rateUnit(pair.baseLabel, pair.baseVolume)} title={pair.baseLabel} width="19" height="19" />
								{:else}
									<span class="sr-only">{rateUnit(pair.baseLabel, pair.baseVolume)}</span>
								{/if}
							</td>
							<td class="value" role="cell">
								<span class="mobile-label">Value traded</span>
								{#if pair.divineVolume != null}
									<strong>{formatVolume(pair.divineVolume)}</strong> <img class="unit-icon" alt="Divine Orbs" title="Divine Orbs" width="19" height="19" src={data.divineIcon} />
								{:else}
									{@render unavailable('Divine valuation unavailable')}
								{/if}
								<details class="quote-details">
									<summary aria-label={`Quote traded for ${pair.label}`} title="Quote traded">···</summary>
									<div>
										<span class="unit">Quote traded</span>
										<strong>{formatMarketNumber(pair.quoteVolume)}</strong>
										<span class="unit">{rateUnit(pair.quoteLabel, pair.quoteVolume)}</span>
									</div>
								</details>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>

	{#if data.total > 0}
		<nav class="pager" aria-label="Pages">
			<span>{rangeStart}–{rangeEnd} of {data.total}</span>
			{#if pageCount > 1}
				<div class="page-links">
					{#if data.page > 1}
						<a href={hrefWithPage(1)}>First</a>
						<a href={hrefWithPage(data.page - 1)}>Previous</a>
					{/if}
					<span>Page {data.page} of {pageCount}</span>
					{#if data.page < pageCount}
						<a href={hrefWithPage(data.page + 1)}>Next</a>
						<a href={hrefWithPage(pageCount)}>Last</a>
					{/if}
				</div>
			{/if}
		</nav>
	{/if}
</main>

<MarketFooter browserEnabled={data.browserAnalyticsEnabled} serverEnabled={data.serverAnalyticsEnabled} />

<style>
	.markets-page { width: min(100%, 94rem); margin: 0 auto; padding: 1.2rem var(--page-gutter) 0; }
	.realm-choice { flex: none; }
	.league-choice { min-width: 0; }
	.league-choice select { width: 100%; max-width: 16rem; text-overflow: ellipsis; }
	.page-title { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 0.3rem 1rem; }
	h1 { margin: 0; font: 700 clamp(1.8rem, 3.2vw, 2.5rem)/1.12 var(--heading-font); }
	form, .desktop-filters, .sheet-fields { display: flex; align-items: end; gap: 0.7rem; }
	form { margin-top: 1rem; }
	label, .item-filter { display: flex; flex-direction: column; gap: 0.28rem; min-width: 0; }
	form label, .sheet-fields label { color: var(--muted); font-size: 0.8rem; }
	.item-filter { width: min(24rem, 48vw); }
	.filters-button { display: none; }
	.sheet-fields > label { flex: 1; }
	.apply { margin-top: 0.8rem; }
	.filter-note, .results-meta { color: var(--muted); font-size: 0.8rem; }
	.results-meta { display: flex; align-items: center; gap: 0.4rem; margin: 0.75rem 0 0.55rem; }
	.loading { margin-inline-start: auto; color: var(--accent); }
	.status { margin: 0.5rem 0; padding: 0.75rem; border: 1px solid var(--border); border-radius: 0.4rem; }
	.status button { margin-left: 0.5rem; }
	table { width: 100%; border-spacing: 0; table-layout: fixed; font-variant-numeric: tabular-nums; }
	th, td { text-align: right; padding: 0.34rem 0.65rem; border-bottom: 1px solid var(--border); }
	th { background: var(--surface-raised); color: var(--muted); font-size: 0.78rem; font-weight: 650; }
	th:first-child { width: 31%; text-align: left; }
	th:nth-child(2) { width: 16%; }
	th:nth-child(3) { width: 9%; }
	th:nth-child(4) { width: 10%; }
	th:nth-child(5) { width: 17%; }
	td { background: var(--surface); font-size: 0.85rem; overflow-wrap: anywhere; }
	td.trend { height: 2.5rem; }
	tbody tr:nth-child(even) td { background: color-mix(in srgb, var(--surface), var(--page) 35%); }
	tbody tr:hover td, tbody tr:focus-within td { background: var(--surface-hover); }
	.price strong { white-space: nowrap; }
	.pair { text-align: left; }
	.pair a { display: flex; align-items: center; min-height: 1.65rem; gap: 0.55rem; color: var(--text); text-decoration: none; font-weight: 650; }
	.pair a:hover { color: var(--accent); }
	.pair img { flex: none; object-fit: contain; }
	.unit-icon { vertical-align: middle; object-fit: contain; margin-left: 0.15rem; }
	.unit { color: var(--muted); font-size: 0.77rem; }
	.up { color: var(--positive); }
	.down { color: var(--negative); }
	.mobile-label { display: none; }
	.value { position: relative; padding-right: 2rem; }
	.quote-details { position: absolute; right: 0.45rem; top: 50%; transform: translateY(-50%); }
	.quote-details summary { list-style: none; padding: 0.15rem 0.2rem; color: var(--accent); font-weight: 700; line-height: 1; }
	.quote-details summary::-webkit-details-marker { display: none; }
	.quote-details[open] { z-index: 1; }
	.quote-details div {
		position: absolute;
		right: 0;
		top: calc(100% + 0.25rem);
		width: max-content;
		max-width: min(13rem, 70vw);
		padding: 0.55rem;
		border: 1px solid var(--border);
		border-radius: 0.4rem;
		background: var(--surface-raised);
		box-shadow: 0 8px 20px #0005;
	}
	.quote-details div span:first-child { display: block; }
	.pager, .page-links { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem 0.85rem; }
	.pager { justify-content: space-between; margin-top: 0.75rem; color: var(--muted); font-size: 0.82rem; }
	.page-links a { padding: 0.25rem; }

	@media (max-width: 799px) {
		.markets-page { padding-top: 0.85rem; }
		.page-title { align-items: flex-start; flex-direction: column; }
		form { align-items: stretch; gap: 0.55rem; }
		.item-filter { width: auto; flex: 1; }
		.desktop-filters { display: none; }
		.filters-button { display: flex; flex-direction: column; justify-content: center; max-width: 45%; text-align: left; }
		.filters-button span { color: var(--muted); font-size: 0.68rem; }
		table, tbody { display: block; }
		thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
		tbody tr { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.3rem 0.6rem; background: var(--surface); padding: 0.62rem 0.7rem; border-bottom: 1px solid var(--border); }
		tbody tr:nth-child(even) { background: color-mix(in srgb, var(--surface), var(--page) 35%); }
		tbody tr td, tbody tr:nth-child(even) td, tbody tr:hover td, tbody tr:focus-within td { border: 0; padding: 0; background: transparent; }
		.pair { grid-column: 1 / -1; }
		.pair a { margin-right: 1.6rem; }
		.price, .base, .value { text-align: left; }
		.price { grid-column: 1 / -1; grid-row: 2; margin-right: 5rem; }
		.change { grid-column: 2; grid-row: 2; justify-self: end; }
		.trend { display: none; }
		.base, .value { grid-row: 3; }
		.value { position: static; }
		.mobile-label { display: block; color: var(--muted); font-size: 0.72rem; }
		.quote-details { top: 0.6rem; right: 0.65rem; transform: none; }
		.quote-details summary { padding: 0.35rem; }
	}
</style>
