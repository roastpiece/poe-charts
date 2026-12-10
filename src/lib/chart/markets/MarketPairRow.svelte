<script lang="ts">
	import { preferredMarketQuote } from '#lib/common/marketQuote.ts';
	import { formatOverviewPrice, rateUnit } from '#lib/marketFormat.ts';
	import type { SidebarPairRate } from '#lib/chart/marketInput.ts';
	import type { MarketPairOption } from '#lib/chart/types.ts';
	import type { OverviewPairRow } from '#lib/overviewPage.ts';

	let { pair, row, rate, selected, grouped = false, onclick }: {
		pair: MarketPairOption; row?: OverviewPairRow; rate?: SidebarPairRate; selected: boolean;
		grouped?: boolean; onclick: () => void;
	} = $props();

	const swapped = $derived(rate ? rate.baseItem === pair.quote.path
		: preferredMarketQuote(pair.base.path, pair.quote.path) === pair.base.path);
	const base = $derived(swapped ? pair.quote : pair.base);
	const quote = $derived(swapped ? pair.base : pair.quote);
	const label = $derived(row?.label ?? `${base.label} / ${quote.label}`);
	const baseIcon = $derived(row ? row.baseIcon : base.icon);
	const quoteIcon = $derived(row ? row.quoteIcon : quote.icon);
	const quoteLabel = $derived(row?.quoteLabel ?? quote.label);
	const price = $derived(row ? row.points.findLast((point) => point.value != null)?.value : rate?.rate);
</script>

<button class={['pair-row', { grouped }]} type="button" aria-current={selected ? 'true' : undefined} title={label} {onclick}>
	<span class="base-icon">{#if baseIcon}<img src={baseIcon} alt="" width="24" height="24" />{/if}</span>
	<span class="pair-info">
		<span class="pair-label">{label}</span>
		<span class="row-price">
			{#if price != null}
				{formatOverviewPrice(price)}
				{#if quoteIcon}<img src={quoteIcon} alt={rateUnit(quoteLabel, price)} width="16" height="16" />
				{:else}<span class="quote-label">{rateUnit(quoteLabel, price)}</span>{/if}
			{:else}
				<span aria-hidden="true">—</span><span class="sr-only">Rate unavailable</span>
			{/if}
		</span>
	</span>
</button>

<style lang="scss">
	.pair-row {
		width: 100%;
		height: 3.1rem;
		border: 1px solid transparent;
		background: transparent;
		display: grid;
		grid-template-columns: 1.5rem minmax(0, 1fr);
		align-items: center;
		gap: 0.5rem;
		text-align: left;
		padding: 0.25rem 0.35rem;
	}
	.pair-row[aria-current] { background: var(--accent-surface); border-color: var(--border); }
	.pair-row.grouped { padding-inline-start: 0.7rem; background: transparent; }
	.base-icon { display: grid; place-items: center; }
	img { display: block; flex: none; object-fit: contain; }
	.pair-info { min-width: 0; }
	.pair-label, .quote-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.pair-label { display: block; font-size: 0.82rem; font-weight: 650; }
	.row-price { display: flex; align-items: center; gap: 0.3rem; height: 1rem; color: var(--muted); font-size: 0.72rem; font-variant-numeric: tabular-nums; }
</style>
