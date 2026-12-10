<script lang="ts">
	import Sparkline from '#lib/Sparkline.svelte';
	import { formatMarketChange, formatMarketNumber, formatOverviewPrice, formatVolume, rateUnit } from '#lib/marketFormat.ts';
	import type { OverviewPairDetails } from '#lib/overviewPage.ts';
	import Icon from '#lib/ui/Icon.svelte';

	let { pair, divineIcon, striped, alternate = false, disclosure }: {
		pair: OverviewPairDetails;
		divineIcon: string | null;
		striped: boolean;
		alternate?: boolean;
		disclosure?: { expanded: boolean; controls: string; ontoggle: () => void };
	} = $props();

	const price = $derived(pair.points.findLast((point) => point.value != null)?.value);

	const toggleFromRow = (event: MouseEvent) => {
		if (!disclosure) return;
		const target = event.target;
		if (!(target instanceof Element) || target.closest('a, button, summary, details')) return;
		disclosure.ontoggle();
	};
</script>

{#snippet unavailable(label: string)}
	<span title={label}><span aria-hidden="true">—</span><span class="sr-only">{label}</span></span>
{/snippet}

<!-- svelte-ignore a11y_no_redundant_roles (mobile rows use CSS grid) -->
<tr role="row" class={{ striped, alternate, 'group-head': disclosure?.expanded, 'group-child': alternate }}
	data-overview-file={pair.fileKey}
	data-overview-alternate={alternate ? '' : undefined}
	onclick={toggleFromRow}>
	<td class="toggle-row" role="cell">
		{#if disclosure}
			<button type="button" class="toggle" aria-label={`Other pairs for ${pair.baseLabel}`}
				aria-expanded={disclosure.expanded} aria-controls={disclosure.controls}
				onclick={disclosure.ontoggle}>
				<div class="chevron-desktop">
					<Icon name={disclosure.expanded ? 'chevron-down' : 'chevron-right'} size={16} />
				</div>
				<div class="chevron-mobile">
					<Icon name={disclosure.expanded ? 'chevron-up' : 'chevron-down'} size={16} />
				</div>
			</button>
		{/if}
	</td>
	<td class="pair" role="cell">
		<div class="pair-content">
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
	<td class={['trend', { 'has-spark': pair.changePercent != null }]} role="cell">
		{#if pair.changePercent != null}
			{#key JSON.stringify(pair.points)}
				<Sparkline points={pair.points} change={pair.changePercent} />
			{/key}
		{:else}
			{@render unavailable('Trend unavailable')}
		{/if}
	</td>
	<td class="base" role="cell">
		<span class="mobile-label">Base volume</span>
		<strong>{formatVolume(pair.baseVolume)}</strong>
		{#if pair.baseIcon}
			<img class="unit-icon" src={pair.baseIcon} alt={rateUnit(pair.baseLabel, pair.baseVolume)} title={pair.baseLabel} width="19" height="19" />
		{:else}
			<span class="sr-only">{rateUnit(pair.baseLabel, pair.baseVolume)}</span>
		{/if}
	</td>
	<td class="value" role="cell">
		<span class="mobile-label">Value volume</span>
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
	.alternate .pair-content { padding-inline-start: 1.15rem; }
	tr.group-head td:first-child,
	tr.group-child td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
	tr.group-head td { border-bottom-color: transparent; }
	tr.group-child td,
	tr.striped.group-child td { background: color-mix(in srgb, var(--accent), var(--surface) 91%); }
	tr.group-child:hover td,
	tr.group-child:focus-within td { background: color-mix(in srgb, var(--accent), var(--surface-hover) 88%); }
	tr.group-child:last-child td { border-bottom: 2px solid var(--border); }
	.toggle-row .toggle {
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
	.toggle-row .toggle:hover { background: var(--surface-raised); }
	.chevron-desktop { display: block; }
	.chevron-mobile { display: none; }

	@media (max-width: 799px) {
		.chevron-desktop { display: none; }
		.chevron-mobile { display: block; }

		tr { position: relative; display: grid; grid-template-columns: 5.65rem 1fr max-content 3.5rem; align-items: center; gap: 0.12rem 0.45rem; background: var(--surface); padding: 0.32rem 0.7rem; border-bottom: 1px solid var(--border); }
		tr:has(.toggle) { grid-template-columns: minmax(0, 1.15fr) minmax(4.75rem, 1fr) max-content auto; cursor: pointer; }
		tr.striped { background: color-mix(in srgb, var(--surface), var(--page) 35%); }
		tr td, tr.striped td, tr:hover td, tr:focus-within td { border: 0; padding: 0; background: transparent; }
		.pair { grid-column: 1 / 3; grid-row: 1; min-width: 0; }
		.pair-content { display: flex; align-items: center; gap: 0.35rem; }
		tr:has(.toggle) td.pair, tr:has(.toggle) .pair-content { display: contents; }
		.pair a, tr:has(.toggle) .pair-content a { grid-column: 1 / 3; grid-row: 1; min-width: 0; min-height: 0; }
		.pair a span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.alternate .pair-content { padding-inline-start: 0; }
		.price { grid-column: 3 / 4; grid-row: 1; min-width: 0; margin-right: 0; }
		.price-quote { display: flex; align-items: center; justify-content: end; gap: 0.3rem; }
		.quote-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.change { grid-column: 4; grid-row: 2 / span 2; justify-self: end; align-self: center; white-space: nowrap; }
		.base, td.value { grid-column: 1; text-align: left; justify-self: stretch; align-self: start; }
		.base { grid-row: 2; }
		.toggle-row { grid-row: 1; grid-column: 4; justify-self: end; align-self: center; }
		td.value { grid-row: 3; position: static; padding-right: 0; }
		td.trend { grid-column: 2 / 4; grid-row: 2 / span 2; justify-self: stretch; align-self: stretch; width: auto; height: auto; min-width: 0; min-height: 2.6rem; margin: 0; overflow: hidden; }
		.trend:not(.has-spark) { display: none; }
		tr.group-head { border-bottom-color: transparent; border-left: 3px solid var(--accent); }
		tr.group-child { border-left: 3px solid var(--accent); background: color-mix(in srgb, var(--accent), var(--surface) 91%); }
		tr.group-head td,
		tr.group-child td,
		tr.striped.group-child td,
		tr.group-child:hover td,
		tr.group-child:focus-within td,
		tr.group-child:last-child td { background: transparent; border: 0; box-shadow: none; }
		tr.group-child:last-child { border-bottom: 2px solid var(--border); }
		.mobile-label { display: block; color: var(--muted); font-size: 0.68rem; line-height: 1.15; }
		.quote-details { display: none; }
		.quote-name { display: none; }
	}
</style>
