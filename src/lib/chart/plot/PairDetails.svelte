<script lang="ts">
	import PairBookmark from './PairBookmark.svelte';
	import ReverseRate from './ReverseRate.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { formatMarketNumber, rateUnit } from '#lib/marketFormat.ts';
	import type { MarketPairOption } from '#lib/chart/types.ts';
	let { selectedPair, rate, reversed, bookmarked, loading, onbookmark, onreverse }: {
		selectedPair?: MarketPairOption; rate: number | null; reversed: boolean; bookmarked: boolean;
		loading: boolean; onbookmark: () => void; onreverse: () => void;
	} = $props();
	const base = $derived(reversed ? selectedPair?.quote.label : selectedPair?.base.label);
	const quote = $derived(reversed ? selectedPair?.base.label : selectedPair?.quote.label);
	const baseIcon = $derived(reversed ? selectedPair?.quote.icon : selectedPair?.base.icon);
	let titleHovered = $state(false);
	let titlePinned = $state(false);
	let titleButton: HTMLButtonElement;
	const titleExpanded = $derived(titleHovered || titlePinned);
	const pairTitle = $derived(base && quote ? `${base} / ${quote}` : 'Chart');
	const rateText = $derived(base && quote && rate != null
		? `1 ${base} = ${formatMarketNumber(rate)} ${rateUnit(quote, rate)}`
		: loading ? 'Loading exchange rate…' : 'Exchange rate unavailable');
</script>

<div class={['pair-card', { expanded: titleExpanded }]} role="group" aria-label="Pair details"
		onpointerenter={(event) => { if (event.pointerType === 'mouse') titleHovered = true; }}
		onpointerleave={() => { titleHovered = false; }}
		onfocusout={(event) => {
			if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
				if (event.relatedTarget !== titleButton) titlePinned = true;
				return;
			}
			titlePinned = false;
		}}>
		<div class="pair-title-row">
			<h1 id="active-pair-title">
				<button type="button" class="pair-title" bind:this={titleButton}
					aria-expanded={titleExpanded} aria-controls="active-pair-details" title="Exchange rate details"
					onclick={() => { titlePinned = !titlePinned; }}
					onkeydown={(event) => {
						if (event.key === 'Escape') { titlePinned = false; titleHovered = false; }
					}}>
					{#if baseIcon}<img src={baseIcon} alt="" width="20" height="20" />{/if}
					<span>{pairTitle}</span>
					<span class="disclosure"><Icon name={titleExpanded ? 'chevron-down' : 'chevron-right'} size={16} /></span>
				</button>
			</h1>
			{#if selectedPair}
				<PairBookmark {bookmarked} onclick={onbookmark} />
			{/if}
		</div>
		<div class="rate-row" id="active-pair-details" hidden={!titleExpanded}>
			<p id="active-pair-rate">{rateText}</p>
			{#if selectedPair}
				<ReverseRate disabled={rate == null} onclick={onreverse} />
			{/if}
		</div>
	</div>

<style lang="scss">
	h1 { margin: 0; }
	.pair-title-row { display: flex; align-items: center; gap: 0.35rem; }
	.pair-title-row h1 { min-width: 0; }
	.pair-card { display: flex; flex-wrap: wrap; gap: 0.35rem; max-width: 100%; border: 1px solid transparent; padding: 0.25rem 0.3rem; pointer-events: auto; }
	.pair-card.expanded { border-color: var(--control-border); border-radius: var(--panel-radius); background: var(--chart-background); }
	.pair-title {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		min-height: 1.65rem;
		border: 0;
		padding: 0;
		font: 500 1rem/1.2 var(--heading-font);
		background: transparent;
		text-align: left;
		overflow-wrap: anywhere;
	}
	.pair-title:hover:not(:disabled) { background: transparent; }
	.pair-title:focus-visible { outline: 2px solid var(--accent); }
	.pair-title img { flex: none; object-fit: contain; }
	.disclosure { flex: none; color: var(--accent); }
	.rate-row { display: flex; align-items: center; gap: 0.4rem; }
	.rate-row[hidden] { display: none; }
	.rate-row p { margin: 0; font-size: 0.85rem; font-weight: 650; font-variant-numeric: tabular-nums; }
</style>
