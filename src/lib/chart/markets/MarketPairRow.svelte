<script lang="ts">
	import { preferredMarketQuote } from '#lib/common/marketQuote.ts';
	import { formatOverviewPrice, rateUnit } from '#lib/marketFormat.ts';
	import type { MarketPairOption } from '#lib/chart/types.ts';
	import type { OverviewPairRow } from '#lib/overviewPage.ts';

	let { pair, row, selected, onclick }: {
		pair: MarketPairOption; row?: OverviewPairRow; selected: boolean; onclick: () => void;
	} = $props();
	const price = $derived(row?.points.findLast((point) => point.value != null)?.value);
	const savedLabel = (pair: MarketPairOption) =>
		preferredMarketQuote(pair.base.path, pair.quote.path) === pair.base.path
			? `${pair.quote.label} / ${pair.base.label}`
			: pair.label;
</script>

<button class="pair-row" type="button" aria-current={selected ? 'true' : undefined}
	{onclick}>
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

<style lang="scss">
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
