<script lang="ts">
	import Sparkline from '#lib/Sparkline.svelte';
	import { formatMarketChange, formatMarketNumber, formatOverviewPrice, formatVolume, rateUnit } from '#lib/marketFormat.ts';
	import type { OverviewPairDetails } from '#lib/overviewPage.ts';
	import Icon from '#lib/ui/Icon.svelte';

	let { pair, divineIcon, showTrends, striped, alternate = false, disclosure }: {
		pair: OverviewPairDetails;
		divineIcon: string | null;
		showTrends: boolean;
		striped: boolean;
		alternate?: boolean;
		disclosure?: { expanded: boolean; controls: string; ontoggle: () => void };
	} = $props();

	const price = $derived(pair.points.findLast((point) => point.value != null)?.value);
</script>

{#snippet unavailable(label: string)}
	<span title={label}><span aria-hidden="true">—</span><span class="sr-only">{label}</span></span>
{/snippet}

<!-- svelte-ignore a11y_no_redundant_roles (mobile rows use CSS grid) -->
<tr role="row" class={{ striped, alternate }} data-overview-file={pair.fileKey}
	data-overview-alternate={alternate ? '' : undefined}>
	<td class="pair" role="cell">
		<div class="pair-content">
			{#if disclosure}
				<button type="button" class="toggle" aria-label={`Other pairs for ${pair.baseLabel}`}
					aria-expanded={disclosure.expanded} aria-controls={disclosure.controls}
					onclick={disclosure.ontoggle}>
					<Icon name={disclosure.expanded ? 'chevron-down' : 'chevron-right'} size={16} />
				</button>
			{/if}
			<a href={pair.href} aria-label={`${pair.label}, view price history`}>
				{#if pair.baseIcon}<img src={pair.baseIcon} alt="" width="26" height="26" />{/if}
				<span>{pair.baseLabel}</span>
			</a>
		</div>
	</td>
	<td class="price" role="cell">
		<div class="price-quote">
			<span class="price-amount">
				{#if price != null}
					<span class="sr-only">Price, </span><strong>{formatOverviewPrice(price)}</strong>
				{:else}
					{@render unavailable('Price unavailable')}
				{/if}
			</span>
			{#if pair.quoteIcon}
				<img class="quote-icon" src={pair.quoteIcon} alt="" width="19" height="19" />
			{/if}
			<span class="quote-name">{pair.quoteLabel}{#if price != null}<span class="sr-only"> per {pair.baseLabel}</span>{/if}</span>
		</div>
	</td>
	<td class="change" role="cell">
		{#if pair.changePercent != null}
			<span class={{ up: pair.changePercent > 0, down: pair.changePercent < 0 }}>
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
			<strong>{formatVolume(pair.divineVolume)}</strong>
			{#if divineIcon}
				<img class="unit-icon" alt="Divine Orbs" title="Divine Orbs" width="19" height="19" src={divineIcon} />
			{:else}
				<span class="sr-only">Divine Orbs</span>
			{/if}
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

<style lang="scss">
	td { background: var(--surface); font-size: 0.85rem; overflow-wrap: anywhere; }
	td.trend { height: 2.5rem; }
	tr.striped td { background: color-mix(in srgb, var(--surface), var(--page) 35%); }
	tr:hover td, tr:focus-within td { background: var(--surface-hover); }
	.price-quote {
		display: grid;
		grid-template-columns: minmax(5.5rem, 36%) 19px minmax(0, 1fr);
		align-items: center;
		gap: 0.3rem;
	}
	.price-amount { text-align: right; }
	.quote-icon { grid-column: 2; object-fit: contain; }
	.quote-name { grid-column: 3; text-align: left; }
	.pair { text-align: left; }
	.pair a { display: flex; align-items: center; min-height: 1.65rem; gap: 0.55rem; font-weight: 650; text-underline-offset: 0.18em; }
	.pair a:hover { color: var(--text); }
	.pair a:focus-visible { outline: 2px solid var(--accent); }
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
	td { text-align: right; padding: 0.34rem 0.65rem; border-bottom: 1px solid var(--border); }
	.pair-content {
		display: grid;
		grid-template-columns: 1.65rem minmax(0, 1fr);
		align-items: center;
		gap: 0.2rem;
	}
	.pair-content a { grid-column: 2; }
	.alternate .pair-content { padding-inline-start: 0.75rem; }
	.pair-content .toggle {
		display: grid;
		place-items: center;
		width: 1.65rem;
		height: 1.65rem;
		min-height: 0;
		padding: 0;
		color: var(--accent);
		background: transparent;
		border: 0;
		border-radius: 0.3rem;
	}
	.pair-content .toggle:hover { background: var(--surface-raised); }

	@media (max-width: 799px) {
		tr { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.3rem 0.6rem; background: var(--surface); padding: 0.62rem 0.7rem; border-bottom: 1px solid var(--border); }
		tr.striped { background: color-mix(in srgb, var(--surface), var(--page) 35%); }
		tr td, tr.striped td, tr:hover td, tr:focus-within td { border: 0; padding: 0; background: transparent; }
		.pair { grid-column: 1 / -1; }
		.pair a { margin-right: 1.6rem; }
		.base, .value { text-align: left; }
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
