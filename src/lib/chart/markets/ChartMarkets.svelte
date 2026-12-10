<script lang="ts">
	import ChartAction from '#lib/chart/controls/ChartAction.svelte';
	import MarketPairRow from './MarketPairRow.svelte';
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import { overviewCacheKey, readOverviewCache, writeOverviewCache } from '#lib/overviewClientCache.ts';
	import { getOverview } from '#lib/overview.remote.ts';
	import type { OverviewInput, OverviewPageData, OverviewPairRow } from '#lib/overviewPage.ts';
	import { getBookmarkedPairsForLeague } from '#lib/chart/pairs.ts';
	import type { MarketPairOption, PairBookmark } from '#lib/chart/types.ts';

	const dialogTitle = $props.id();

	let { origin, realm, league, pairs, bookmarks, activePair, open, mobile, onclose, onselect }: {
		origin: OverviewInput | undefined;
		realm: string;
		league: string;
		pairs: MarketPairOption[];
		bookmarks: PairBookmark[];
		activePair: string;
		open: boolean;
		mobile: boolean;
		onclose: () => void;
		onselect: (pair: MarketPairOption) => void;
	} = $props();

	let result = $state.raw<{ key: string; data: OverviewPageData }>();
	let errorKey = $state('');
	let retry = $state(0);
	const input = $derived<OverviewInput>(
		origin && origin.realm === realm && origin.league === league ? origin
			: { realm, league, category: null, sort: null, item: null, page: null }
	);
	const key = $derived(overviewCacheKey(input));
	const overview = $derived(result?.key === key ? result.data : undefined);
	const sourcePairKey = (base: string | null, quote: string | null) => JSON.stringify([base, quote]);
	const pairByKey = $derived(new Map(pairs.map((pair) => [sourcePairKey(pair.base.key, pair.quote.key), pair])));

	const ranked = $derived.by(() => {
		const result = new Map<string, { pair: MarketPairOption; row: OverviewPairRow }>();
		for (const row of overview?.pairs ?? []) {
			const params = new URLSearchParams(row.href.split('?')[1]);
			const pair = pairByKey.get(sourcePairKey(params.get('base'), params.get('quote')));
			if (pair && !result.has(pair.value)) result.set(pair.value, { pair, row });
		}
		return result;
	});
	const saved = $derived(new Map(getBookmarkedPairsForLeague(bookmarks, pairs).map((pair) => [pair.value, pair])));
	const rankedWithoutSaved = $derived([...ranked.values()].filter(({ pair }) => !saved.has(pair.value)));
	const filterText = $derived.by(() => {
		if (!overview) return '';
		const selected = overview.items.find((item) => item.id === overview.item)?.label;
		const sort = { base: 'Base traded', quote: 'Quote traded', divine: 'Value traded' }[overview.sort];
		return [selected || overview.category || 'All categories', sort, `Page ${overview.page}`].join(' · ');
	});

	$effect(() => {
		const request = input;
		const requestKey = key;
		const attempt = retry;
		if (!open || !request.league) return;
		const cached = readOverviewCache(requestKey);
		if (cached && !attempt) {
			result = { key: requestKey, data: cached };
			errorKey = '';
			return;
		}

		let current = true;
		errorKey = '';
		void (async () => {
			try {
				const query = getOverview(request);
				if (query.ready || query.error) await query.refresh();
				const data = await query;
				writeOverviewCache(requestKey, data);
				if (current) result = { key: requestKey, data };
			} catch {
				if (current) errorKey = requestKey;
			}
		})();
		return () => { current = false; };
	});
</script>

{#snippet marketRows()}
	{#if league}
		<h3 class="section-title">Saved pairs</h3>
		{#if saved.size}
			<ul aria-label="Saved pairs">
				{#each saved.values() as pair (pair.value)}
					<li><MarketPairRow {pair} row={ranked.get(pair.value)?.row} selected={pair.value === activePair} onclick={() => onselect(pair)} /></li>
				{/each}
			</ul>
		{:else}
			<p class="status">Use the star beside the chart title to save a pair to this browser.</p>
		{/if}
		<h3 class="section-title">Ranked markets</h3>
		{#if filterText}<p class="context">{filterText}</p>{/if}
		{#if errorKey === key}
			<p class="status" role="alert">Could not load ranked markets. <ChartAction label="Retry" onclick={() => { retry += 1; }} /></p>
		{:else if !overview}
			<p class="status" role="status">Loading ranked markets…</p>
		{:else if ranked.size === 0}
			<p class="status">No ranked markets for these filters.</p>
		{:else if rankedWithoutSaved.length === 0}
			<p class="status">All ranked markets for these filters are saved.</p>
		{:else}
			<ul aria-label="Ranked markets">
				{#each rankedWithoutSaved as { pair, row } (pair.value)}
					<li><MarketPairRow {pair} {row} selected={pair.value === activePair} onclick={() => onselect(pair)} /></li>
				{/each}
			</ul>
		{/if}
	{/if}
{/snippet}

{#if mobile}
	<dialog class="sheet" use:modal={() => ({ open: open, close: onclose })} aria-labelledby={dialogTitle}>
		<SheetHeading id={dialogTitle} title="Pairs" onclose={onclose} />
	<div class="content">
			{@render marketRows()}
	</div>
</dialog>
{:else}
	<aside id="chart-markets" aria-label="Chart pairs" hidden={!open}>
		<header><h2>Pairs</h2><ChartAction label="Close" onclick={onclose} /></header>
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
		border: var(--panel-border);
		border-left: 0;
	}
	aside[hidden] { display: none; }
	header { display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.6rem; border-bottom: var(--panel-border); }
	h2 { font-size: 1.05rem; margin: 0; }
	.market-scroll { overflow: auto; min-height: 0; flex: 1; scrollbar-width: thin; }
	ul { list-style: none; margin: 0; padding: 0 0.4rem 0.35rem; }
	.context, .section-title, .status { color: var(--muted); font-size: 0.76rem; margin: 0; padding: 0.55rem 0.65rem 0.25rem; }
	.section-title { font-weight: 650; }
	.context, .status { padding-top: 0.2rem; }
</style>
