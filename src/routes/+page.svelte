<script lang="ts">
	import { afterNavigate, beforeNavigate, goto, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import type { Realm } from '#lib/common/realm.ts';
	import { trackPageView } from '#lib/analytics/siteViews.ts';
	import DataAsOf from '#lib/DataAsOf.svelte';
	import Hint from '#lib/Hint.svelte';
	import MarketHeader from '#lib/MarketHeader.svelte';
	import { modal } from '#lib/ui/modal.svelte.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import OverviewPairGroup from '#lib/overview/OverviewPairGroup.svelte';
	import SearchCombobox, { type ComboboxOption } from '#lib/ui/SearchCombobox.svelte';
	import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
	import { overviewCacheKey, withOverviewRefreshResult, writeOverviewCache } from '#lib/overviewClientCache.ts';
	import { readOverviewInput } from '#lib/overviewPage.ts';
	import { getOverview } from '#lib/overview.remote.ts';
	import { captureOverviewAnchor, findOverviewRow, readSavedOverview, saveOverviewScroll, type OverviewReturnAnchor } from '#lib/overviewScroll.ts';
	import { onMount, tick } from 'svelte';

	const dialogTitle = $props.id();

	let { data } = $props();
	let filtersForm: HTMLFormElement;
	const attachFiltersForm = (form: HTMLFormElement) => { filtersForm = form; };
	let filtersOpen = $state(false);
	let refreshFailed = $state(false);
	let refreshing = $state(false);
	let returnAnchor = $state.raw<OverviewReturnAnchor>();

	const sortLabels = { divine: 'Value traded', base: 'Base traded', quote: 'Quote traded' } as const;
	const selectedItemLabel = $derived(data.items.find((item) => item.id === data.item)?.label ?? '');
	let itemInput = $derived(selectedItemLabel);
	let selectedItem = $derived(data.item);
	let draftCategory = $derived(data.category);
	let draftSort = $derived(data.sort);
	const itemChoices = $derived<ComboboxOption[]>(
		data.items.filter((item) => item.label.toLowerCase().includes(itemInput.trim().toLowerCase()))
			.slice(0, 120).map((item) => ({ id: item.id, primary: item.label }))
	);
	const pageCount = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)));
	const rangeStart = $derived(data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1);
	const rangeEnd = $derived(Math.min(data.page * data.pageSize, data.total));
	const loading = $derived(navigating.to != null || refreshing);
	const chartHref = $derived(`/chart?${new URLSearchParams({ realm: data.realm, league: data.league })}`);
	const description = 'Browse Path of Exile currency exchange markets: trade volume, price change, and recent price history for the current league.';
	const pageTitle = $derived(`${data.league ? `${data.league} Markets` : 'Markets'} | PoE Charts`);
	const canonical = $derived(new URL('/', page.url.origin).href);
	const socialImage = $derived(new URL('/app-icon-512.png', page.url.origin).href);
	const websiteJsonLd = $derived(JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: 'PoE Charts',
		url: canonical,
		description
	}).replaceAll('<', '\\u003c'));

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

	onMount(() => startHourlyRefresh(() => { void refreshOverview(); }));

	const commitFilters = async () => {
		if (!filtersOpen) return;
		const unchanged = draftCategory === data.category && draftSort === data.sort;
		filtersOpen = false;
		if (unchanged) return;
		await tick();
		filtersForm.requestSubmit();
	};

	const discardFilters = () => {
		draftCategory = data.category;
		draftSort = data.sort;
		filtersOpen = false;
	};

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

	const changeRealm = (realm: Realm) => {
		void goto(`/?${new URLSearchParams({ realm, sort: data.sort })}`);
	};

	const hrefWithPage = (pageNumber: number): string => {
		const params = new URLSearchParams(page.url.search);
		if (pageNumber <= 1) params.delete('page');
		else params.set('page', String(pageNumber));
		return params.size ? `/?${params}` : '/';
	};

	beforeNavigate((navigation) => {
		if (navigation.shallow) return;
		returnAnchor = undefined;
		if (navigation.to?.url.pathname !== '/chart') return;
		const input = { ...readOverviewInput(page.url), realm: data.realm, league: data.league };
		const anchor = captureOverviewAnchor(navigation.to.url, data.snapshotRevision);
		saveOverviewScroll(`${page.url.pathname}${page.url.search}`, window.scrollY, input, anchor);
		if (!data.marketLoadError) writeOverviewCache(overviewCacheKey(input), data);
	});

	const scrollToMarketRow = (row: HTMLTableRowElement, viewportTop: number) => {
		window.scrollBy(0, row.getBoundingClientRect().top - viewportTop);
	};

	const restoreMarketRow = (baseItem: string, fileKey: string) => {
		const anchor = returnAnchor;
		if (anchor?.baseItem !== baseItem || anchor.fileKey !== fileKey || anchor.revision !== data.snapshotRevision) return;
		const row = findOverviewRow(baseItem, fileKey);
		if (row) scrollToMarketRow(row, anchor.viewportTop);
	};

	afterNavigate((navigation) => {
		if (navigation.shallow) return;
		refreshFailed = false;
		if (!navigation.from || navigation.from.url.pathname === '/chart') {
			trackPageView(data.browserAnalyticsEnabled, { path: '/', realm: data.realm, league: data.league });
		}
		if (navigation.from?.url.pathname !== '/chart') return;
		const saved = readSavedOverview();
		if (saved?.href !== `${page.url.pathname}${page.url.search}`) return;
		const { anchor, top } = saved;
		const parent = anchor && findOverviewRow(anchor.baseItem);
		if (parent) scrollToMarketRow(parent, anchor.viewportTop);
		else window.scrollTo(0, top);
		if (parent && anchor.alternate && anchor.revision === data.snapshotRevision) returnAnchor = anchor;
	});
</script>

<svelte:head>
	<title>{pageTitle}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonical} />
	{#if page.url.search}
		<meta name="robots" content="noindex" />
	{/if}
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="PoE Charts" />
	<meta property="og:title" content={pageTitle} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonical} />
	<meta property="og:image" content={socialImage} />
	<meta name="twitter:card" content="summary" />
	<meta name="twitter:title" content={pageTitle} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={socialImage} />
	<svelte:element this={"script"} type="application/ld+json">{websiteJsonLd}</svelte:element>
</svelte:head>

<MarketHeader marketsHref={page.url.pathname + page.url.search} {chartHref}
	browserEnabled={Boolean(page.data.browserAnalyticsEnabled)}
	context={{ active: 'markets', realm: data.realm, league: data.league, leagues: data.leagues,
		disabled: loading, onrealmchange: changeRealm, onleaguechange: () => void submitFilters() }} />

{#snippet filterFields(mobile: boolean)}
	<label>
		Category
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
	<div class="market-intro">
			<p>Check the Path of Exile currency exchange rates and 24-hour trading activity. Select an item name to see its price history.</p>
		<details>
			<summary>How to use</summary>
			<ol>
				<li>Choose PoE1 PC or PoE2 and your league. Search for an item or browse by category.</li>
				<li>Change the chart range to see how the price moved. Use the chevron beside an item to see its other quotes.</li>
				<li>Star a pair to find it again under <strong>Pairs</strong>. Copy the chart URL to share the pair and any selected league comparisons.</li>
			</ol>
		</details>
	</div>

	<form id="overview-filters" method="GET" {@attach attachFiltersForm} onsubmit={() => { filtersOpen = false; }}>
		<input type="hidden" name="item" value={selectedItem} />
		<input type="hidden" name="category" value={draftCategory} />
		<input type="hidden" name="sort" value={draftSort} />
		<div class="item-filter">
			<label for="overview-search">Search items</label>
			<SearchCombobox
				id="overview-search"
				clearable
				onclear={clearItem}
				value={itemInput} oninput={(value) => { itemInput = value; }}
				disabled={loading || data.items.length === 0}
				options={itemChoices}
				onchange={onItemChange}
			/>
		</div>
		<div class="desktop-filters">{@render filterFields(false)}</div>
		<button type="button" class="filters-button" aria-label="Filters" aria-haspopup="dialog" aria-expanded={filtersOpen}
			onclick={() => {
				draftCategory = data.category;
				draftSort = data.sort;
				filtersOpen = true;
			}}>
			<Icon name="filter" size={18} />
		</button>
	</form>
	<dialog class="sheet" use:modal={() => ({ open: filtersOpen, close: () => { void commitFilters(); } })}
		aria-labelledby={dialogTitle}
		onclick={(event) => { if (event.target === event.currentTarget) void commitFilters(); }}>
	<SheetHeading id={dialogTitle} title="Market filters" onclose={() => { void discardFilters(); }} />
	<div class="content">
			<div class="sheet-fields">{@render filterFields(true)}</div>
			{#if data.item}<p class="filter-note">Item search includes every base category. Clear the search to use the category filter.</p>{/if}
			<button type="button" class="apply" onclick={commitFilters}>Apply</button>
	</div>
</dialog>

	{#if data.item || loading}
		<div class="results-meta">
			{#if data.item}
				<span>Showing pairs with <strong>{selectedItemLabel}</strong> · All base categories</span>
				<Hint label="Base category paused" text="Clear item search to use the base category filter." />
			{/if}
			{#if loading}<span class="loading" role="status">Loading markets…</span>{/if}
		</div>
	{/if}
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
						<th role="columnheader" scope="col"></th>
						<th role="columnheader" scope="col">Base item</th>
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
				{#key JSON.stringify([data.realm, data.league, data.category, data.item, data.sort, data.page, data.latestTs, data.snapshotRevision])}
					{#each data.pairs as pair, index (pair.baseItem)}
						{@const restoreFileKey = returnAnchor?.baseItem === pair.baseItem && returnAnchor.revision === data.snapshotRevision
							? returnAnchor.fileKey : undefined}
						{#key restoreFileKey}
							<OverviewPairGroup {pair} {data} striped={index % 2 === 1} {restoreFileKey}
								onrestored={restoreMarketRow} onrefresh={() => void refreshOverview()} />
						{/key}
					{/each}
				{/key}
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

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;

	.markets-page { width: min(100%, 94rem); margin: 0 auto; padding: 1.2rem var(--page-gutter) 0; }
	.page-title { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 0.3rem 1rem; }
	h1 { margin: 0; font: 700 clamp(1.8rem, 3.2vw, 2.5rem)/1.12 var(--heading-font); }
	.market-intro { margin-top: 0.35rem; color: var(--muted); font-size: 0.875rem; }
	.market-intro p { margin: 0; }
	.market-intro details { margin-top: 0.25rem; }
	.market-intro summary { width: fit-content; padding-block: 0.2rem; color: var(--accent); }
	.market-intro summary:focus-visible { outline: 2px solid var(--accent); }
	.market-intro ol { margin: 0.3rem 0 0; padding-inline-start: 1.2rem; }
	.market-intro li + li { margin-top: 0.25rem; }
	form, .desktop-filters, .sheet-fields { display: flex; align-items: end; gap: 0.7rem; }
	form { margin-top: 1rem; }
	label, .item-filter { display: flex; flex-direction: column; gap: 0.28rem; min-width: 0; }
	form label, .sheet-fields label { color: var(--muted); font-size: 0.8rem; }
	.item-filter { width: min(24rem, 48vw); }
	.filters-button { display: none; }
	.sheet-fields > label { flex: 1; }
	.apply { width: 100%; margin-top: 0.8rem; }
	.filter-note, .results-meta { color: var(--muted); font-size: 0.8rem; }
	.results-meta { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.75rem; }
	.results { margin-top: 0.55rem; }
	.loading { margin-inline-start: auto; color: var(--accent); }
	.status { margin: 0.5rem 0; padding: 0.75rem; border: 1px solid var(--border); border-radius: 0.4rem; }
	.status button { margin-left: 0.5rem; }
	table { width: 100%; border-spacing: 0; table-layout: fixed; font-variant-numeric: tabular-nums; }
	th { text-align: right; padding: 0.34rem 0.65rem; border-bottom: 1px solid var(--border); }
	th { background: var(--surface-raised); color: var(--muted); font-size: 0.78rem; font-weight: 650; }
	th:nth-child(1) { width: 3%; }
	th:nth-child(2) { width: 23%; text-align: left; }
	th:nth-child(3) { width: 24%; text-align: left; }
	th:nth-child(4) { width: 9%; }
	th:nth-child(5) { width: 10%; }
	th:nth-child(6) { width: 17%; }
	.pager, .page-links { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem 0.85rem; }
	.pager { justify-content: space-between; margin-top: 0.75rem; color: var(--muted); font-size: 0.82rem; }
	.page-links a { padding: 0.25rem; }

	@media (max-width: 799px) {
		.markets-page { padding-top: 0.85rem; }
		.page-title { align-items: flex-start; flex-direction: column; }
		form { align-items: end; gap: 0.55rem; }
		.item-filter { width: auto; flex: 1; }
		.desktop-filters { display: none; }
		.filters-button {
			display: flex;
			align-items: center;
			justify-content: center;
			flex: none;
			width: 2.15rem;
			height: 2.15rem;
			padding: 0;
		}
		table { display: block; }
		thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

	}
</style>
