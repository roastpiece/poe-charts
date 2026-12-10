<script lang="ts">
	import ChartAction from '#lib/chart/controls/ChartAction.svelte';
	import MarketPairRow from './MarketPairRow.svelte';
	import { sidebarRequest } from './sidebarRequest.svelte.ts';
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';
	import { overviewCacheKey, readOverviewCache, writeOverviewCache } from '#lib/overviewClientCache.ts';
	import { getOverview } from '#lib/overview.remote.ts';
	import type { OverviewInput } from '#lib/overviewPage.ts';
	import { getSidebarRates, getSidebarRelated } from '#lib/chart/market.remote.ts';
	import { SIDEBAR_RATE_BATCH_SIZE } from '#lib/chart/marketInput.ts';
	import { getBookmarkedPairsForLeague } from '#lib/chart/pairs.ts';
	import type { MarketPairOption, PairBookmark } from '#lib/chart/types.ts';
	import type { Realm } from '#lib/common/realm.ts';

	const dialogTitle = $props.id();
	let { origin, realm, league, latest, pairs, bookmarks, activePair, open, mobile, loadingOptions, onclose, onselect }: {
		origin: OverviewInput | undefined;
		realm: Realm;
		league: string;
		latest: number | null;
		pairs: MarketPairOption[];
		bookmarks: PairBookmark[];
		activePair: string;
		open: boolean;
		mobile: boolean;
		loadingOptions: boolean;
		onclose: () => void;
		onselect: (pair: MarketPairOption) => void;
	} = $props();

	const initial = $derived<OverviewInput>(
		origin?.realm === realm && origin.league === league ? origin
			: { realm, league, category: null, sort: null, item: null, page: null }
	);
	let category = $derived(initial.category);
	let item = $derived(initial.item);
	let page = $derived(initial.page);
	const sort = $derived<'base' | 'quote' | 'divine'>(initial.sort === 'base' || initial.sort === 'quote' ? initial.sort : 'divine');
	const input = $derived<OverviewInput>({ realm, league, category, sort: initial.sort, item, page });
	const rankedKey = $derived(overviewCacheKey(input));
	const canLoad = $derived(open && Boolean(league) && !loadingOptions);
	const pairByFile = $derived(new Map(pairs.map((pair) => [pair.value, pair])));
	const saved = $derived(new Map(getBookmarkedPairsForLeague(bookmarks, pairs).map((pair) => [pair.value, pair])));
	const savedFiles = $derived([...saved.keys()]);

	const rankedRequest = sidebarRequest(() => {
		if (!canLoad) return;
		const request = input;
		const key = rankedKey;
		const timestamp = latest;
		return {
			key: JSON.stringify([key, timestamp]),
			async load(refresh) {
				const cached = readOverviewCache(key);
				if (cached && !refresh && (timestamp === null || (cached.latestTs ?? 0) >= timestamp)) return cached;

				const query = getOverview(request);
				if (query.ready || query.error) await query.refresh();
				const data = await query;
				writeOverviewCache(key, data);
				return data;
			}
		};
	});

	const savedRequest = sidebarRequest(() => {
		if (!canLoad || !savedFiles.length) return;
		const scope = { realm, league };
		const files = savedFiles;
		return {
			key: JSON.stringify([scope, latest, files]),
			async load() {
				const rates = [];
				for (let offset = 0; offset < files.length; offset += SIDEBAR_RATE_BATCH_SIZE) {
					const query = getSidebarRates({ ...scope, fileKeys: files.slice(offset, offset + SIDEBAR_RATE_BATCH_SIZE) });
					if (query.ready || query.error) await query.refresh();
					rates.push(...await query);
				}
				return new Map(rates.map((rate) => [rate.fileKey, rate]));
			}
		};
	});

	const relatedRequest = sidebarRequest(() => {
		if (!canLoad || !pairByFile.has(activePair)) return;
		const request = { realm, league, marketFile: activePair, sort };
		return {
			key: JSON.stringify([request, latest]),
			async load() {
				const query = getSidebarRelated(request);
				if (query.ready || query.error) await query.refresh();
				return await query;
			}
		};
	});

	const overview = $derived(rankedRequest.data);
	const filterData = $derived(rankedRequest.latestData);

	const related = $derived((relatedRequest.data ?? []).flatMap((rate) => {
		const pair = pairByFile.get(rate.fileKey);
		return pair && !saved.has(rate.fileKey) ? [{ pair, rate }] : [];
	}));
	const relatedFiles = $derived(new Set(related.map(({ pair }) => pair.value)));
	const ranked = $derived((overview?.pairs ?? []).flatMap((row) => {
		const pair = pairByFile.get(row.fileKey);
		return pair && !saved.has(row.fileKey) && !relatedFiles.has(row.fileKey) ? [{ pair, row }] : [];
	}));
	const activeItem = $derived(item !== '' ? overview?.item ?? filterData?.item ?? item : '');
	const itemLabel = $derived(filterData?.items.find(({ id }) => id === activeItem)?.label ?? activeItem);
	const pageCount = $derived(overview ? Math.max(1, Math.ceil(overview.total / overview.pageSize)) : 1);
	const categoryId = `${dialogTitle}-category`;
	const rankedHeadingId = `${dialogTitle}-ranked`;

	function changeFilter(nextCategory: string | null) {
		category = nextCategory;
		item = '';
		page = '1';
	}

	function changePage(next: number) {
		document.getElementById(rankedHeadingId)?.focus();
		page = String(next);
	}
</script>

{#snippet marketRows()}
	{#if loadingOptions}
		<p class="status" role="status">Loading pairs…</p>
	{:else if !league}
		<p class="status">No league selected.</p>
	{:else}
		<section aria-label="Saved pairs">
			<h3>Saved pairs</h3>
			{#if saved.size}
				{#if savedRequest.failed}
					<p class="status" role="alert">Could not load saved rates. <ChartAction compact label="Retry" onclick={savedRequest.retry} /></p>
				{:else if !savedRequest.data}
					<p class="status" role="status">Loading saved rates…</p>
				{/if}
				<ul>
					{#each saved.values() as pair (pair.value)}
						<li><MarketPairRow {pair} rate={savedRequest.data?.get(pair.value)} selected={pair.value === activePair} onclick={() => onselect(pair)} /></li>
					{/each}
				</ul>
			{:else}
				<p class="status">Use the star beside the chart title to save a pair.</p>
			{/if}
		</section>

		<section aria-label="Related pairs">
			<h3>Related pairs</h3>
			{#if relatedRequest.failed}
				<p class="status" role="alert">Could not load related pairs. <ChartAction compact label="Retry" onclick={relatedRequest.retry} /></p>
			{:else if !pairByFile.has(activePair)}
				<p class="status">Select a pair to see related markets.</p>
			{:else if !relatedRequest.data}
				<p class="status" role="status">Loading related pairs…</p>
			{:else if related.length}
				<ul class="pair-group">
					{#each related as { pair, rate } (pair.value)}
						<li><MarketPairRow {pair} {rate} grouped selected={false} onclick={() => onselect(pair)} /></li>
					{/each}
				</ul>
			{:else}
				<p class="status">{relatedRequest.data.length ? 'Related pairs are listed under Saved pairs.' : 'No other ranked pairs in this group.'}</p>
			{/if}
		</section>

		<section aria-label="Ranked markets">
			<h3 id={rankedHeadingId} tabindex="-1">Ranked markets</h3>
			{#if filterData}
				<div class="filters">
					<label for={categoryId}>Category</label>
					<select id={categoryId} value={overview?.category ?? category ?? filterData.category} disabled={Boolean(activeItem)}
						onchange={(event) => changeFilter(event.currentTarget.value)}>
						<option value="">All categories</option>
						{#each filterData.categories as option (option)}
							<option value={option}>{option}</option>
						{/each}
					</select>
					{#if activeItem}
						<div class="item-filter"><span title={itemLabel}>{itemLabel}</span><ChartAction compact label="Clear item" onclick={() => changeFilter(category)} /></div>
					{/if}
				</div>
			{/if}
			{#if rankedRequest.failed}
				<p class="status" role="alert">Could not load ranked markets. <ChartAction compact label="Retry" onclick={rankedRequest.retry} /></p>
			{:else if !overview}
				<p class="status" role="status">Loading ranked markets…</p>
			{:else}
				{#if pageCount > 1}
					<nav aria-label="Market pages">
						<ChartAction compact label="Previous" disabled={overview.page <= 1} onclick={() => changePage(overview.page - 1)} />
						<span aria-live="polite">{overview.page} / {pageCount}</span>
						<ChartAction compact label="Next" disabled={overview.page >= pageCount} onclick={() => changePage(overview.page + 1)} />
					</nav>
				{/if}
				{#if ranked.length}
					<ul>
						{#each ranked as { pair, row } (pair.value)}
							<li><MarketPairRow {pair} {row} selected={pair.value === activePair} onclick={() => onselect(pair)} /></li>
						{/each}
					</ul>
				{:else}
					<p class="status">{overview.pairs.length ? 'No additional markets on this page.' : 'No ranked markets for these filters.'}</p>
				{/if}

			{/if}
		</section>
	{/if}
{/snippet}

{#if mobile}
	<dialog class="sheet" id="chart-markets" use:modal={() => ({ open, close: onclose })} aria-labelledby={dialogTitle}>
		<SheetHeading id={dialogTitle} title="Pairs" {onclose} />
		<div class="content market-scroll">{@render marketRows()}</div>
	</dialog>
{:else}
	<aside id="chart-markets" aria-labelledby={dialogTitle} hidden={!open}>
		<SheetHeading id={dialogTitle} title="Pairs" {onclose} />
		<div class="market-scroll">{@render marketRows()}</div>
	</aside>
{/if}

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;

	aside {
		grid-area: markets;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border-block: var(--panel-border);
	}
	aside[hidden] { display: none; }
	.market-scroll { padding: 0; overflow: auto; min-height: 0; flex: 1; scrollbar-width: thin; }
	section { padding: 0.65rem 0.5rem; }
	section + section { border-top: var(--panel-border); }
	h3 { font-size: 0.86rem; font-weight: 650; margin: 0 0 0.4rem; padding-inline: 0.35rem; }
	ul { list-style: none; margin: 0; padding: 0; }
	.pair-group {
		margin-inline: 0.35rem;
		border-inline-start: 3px solid var(--accent);
		border-radius: 0 0.35rem 0.35rem 0;
		background: color-mix(in srgb, var(--accent), var(--surface) 92%);
	}
	.status { margin: 0.3rem 0; padding-inline: 0.35rem; color: var(--muted); font-size: 0.78rem; }
	.filters { display: grid; gap: 0.3rem; padding: 0 0.35rem 0.45rem; font-size: 0.8rem; }
	select { min-width: 0; width: 100%; border: 1px solid var(--control-border); }
	.item-filter, nav { display: flex; align-items: center; justify-content: space-between; gap: 0.35rem; }
	.item-filter span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	nav { padding: 0 0.35rem 0.45rem; font-size: 0.78rem; font-variant-numeric: tabular-nums; }
</style>
