<script lang="ts">
	import { preferredMarketQuote } from '#lib/common/marketQuote.ts';
	import Sheet from '#lib/Sheet.svelte';
	import { formatOverviewPrice, rateUnit } from '#lib/marketFormat.ts';
	import { overviewCacheKey, readOverviewCache, writeOverviewCache } from '#lib/overviewClientCache.ts';
	import { getOverview } from '#lib/overview.remote.ts';
	import type { OverviewInput, OverviewPageData, OverviewPairRow } from '#lib/overviewPage.ts';
	import { getBookmarkedPairsForLeague } from './pairs.ts';
	import type { MarketPairOption, PairBookmark } from './types.ts';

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
	const saved = $derived(getBookmarkedPairsForLeague(bookmarks, pairs));
	const rows = $derived.by(() => {
		const deduped = new Map(saved.map((pair) => [pair.value, { pair, row: ranked.get(pair.value)?.row, saved: true }]));
		for (const [value, entry] of ranked) {
			if (!deduped.has(value)) deduped.set(value, { ...entry, saved: false });
		}
		return [...deduped.values()];
	});
	const savedLabel = (pair: MarketPairOption) =>
		preferredMarketQuote(pair.base.path, pair.quote.path) === pair.base.path
			? `${pair.quote.label} / ${pair.base.label}`
			: pair.label;
	const savedCount = $derived(rows.filter((entry) => entry.saved).length);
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
	{#if filterText}<p class="context">{filterText}</p>{/if}
	{#if errorKey === key}
		<p class="status" role="alert">Could not load ranked markets. <button type="button" onclick={() => { retry += 1; }}>Retry</button></p>
	{:else if !overview && league}
		<p class="status" role="status">Loading ranked markets…</p>
	{:else if ranked.size === 0}
		<p class="status">No ranked markets for these filters.</p>
	{/if}
	<ul aria-label="Saved and ranked markets">
		{#each rows as { pair, row, saved }, index (pair.value)}
			{@const price = row?.points.findLast((point) => point.value != null)?.value}
			<li>
				{#if saved && index === 0}<p class="section-title">Saved pairs</p>{/if}
				{#if !saved && index === savedCount}<p class="section-title">Ranked markets</p>{/if}
				<button class="pair-row" type="button" aria-current={pair.value === activePair ? 'true' : undefined}
					onclick={() => onselect(pair)}>
					{#if row?.baseIcon}<img src={row.baseIcon} alt="" width="24" height="24" />{/if}
					<span>
						<span class="pair-label">{row?.label ?? savedLabel(pair)}</span>
						{#if price != null && row}
							<span class="row-price">{formatOverviewPrice(price)}
								{#if row.quoteIcon}<img src={row.quoteIcon} alt={rateUnit(row.quoteLabel, price)} title={row.quoteLabel} width="16" height="16" />
								{:else}<span class="sr-only">{rateUnit(row.quoteLabel, price)}</span>{/if}
							</span>
						{/if}
					</span>
				</button>
			</li>
		{/each}
	</ul>
{/snippet}

{#if mobile}
	<Sheet {open} title="Markets" {onclose}>{@render marketRows()}</Sheet>
{:else}
	<aside id="chart-markets" aria-label="Chart markets" hidden={!open}>
		<header><h2>Markets</h2><button type="button" onclick={onclose}>Close</button></header>
		<div class="market-scroll">{@render marketRows()}</div>
	</aside>
{/if}

<style>
	aside {
		grid-area: markets;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border: 1px solid var(--border);
		border-left: 0;
	}
	aside[hidden] { display: none; }
	header { display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--border); }
	h2 { font-size: 1.05rem; margin: 0; }
	.market-scroll { overflow: auto; min-height: 0; flex: 1; scrollbar-width: thin; }
	ul { list-style: none; margin: 0; padding: 0 0.4rem 0.35rem; }
	.context, .section-title, .status { color: var(--muted); font-size: 0.76rem; margin: 0; padding: 0.55rem 0.65rem 0.25rem; }
	.section-title { font-weight: 650; }
	.pair-row {
		width: 100%;
		border-color: transparent;
		background: transparent;
		display: flex;
		align-items: center;
		gap: 0.55rem;
		text-align: left;
		padding: 0.45rem 0.55rem;
		overflow-wrap: anywhere;
	}
	.pair-row[aria-current] { background: var(--accent-surface); border-color: var(--border); color: var(--text); }
	img { flex: none; object-fit: contain; }
	.pair-label { display: block; font-size: 0.82rem; font-weight: 650; }
	.row-price { display: flex; align-items: center; gap: 0.3rem; color: var(--muted); font-size: 0.72rem; font-variant-numeric: tabular-nums; }
</style>
