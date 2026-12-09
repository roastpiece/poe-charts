<script lang="ts">
	import SearchCombobox, { type ComboboxOption } from '#lib/ui/SearchCombobox.svelte';
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import type { MarketPairOption } from '#lib/chart/types.ts';

	const dialogTitle = $props.id();
	let { open, marketPairs, onselectpair, onclose }: {
		open: boolean; marketPairs: MarketPairOption[]; onselectpair: (pair: MarketPairOption) => void; onclose: () => void;
	} = $props();
	let pairQuery = $derived(open ? '' : null);
	const pairChoices = $derived.by(() => {
		const terms = (pairQuery ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
		return marketPairs.filter((pair) => terms.every((term) => pair.label.toLowerCase().includes(term)))
			.slice(0, 120).map((pair) => ({ id: pair.value, primary: pair.label }));
	});
	const choosePair = (id: string | null) => {
		const pair = marketPairs.find((entry) => entry.value === id);
		if (!pair) return;
		onselectpair(pair);
		onclose();
	};
</script>

<dialog class="sheet" use:modal={() => ({ open: open, close: onclose })} aria-labelledby={dialogTitle}>
	<SheetHeading id={dialogTitle} title="Find a pair" onclose={onclose} />
	<div class="content">
	<div class="pair-search">
		<label for="chart-pair-search">Search by item or pair name</label>
		<SearchCombobox id="chart-pair-search" clearable value={pairQuery ?? ''} oninput={(value) => { pairQuery = value; }} options={pairChoices} onchange={choosePair} />
	</div>
	{#if pairQuery?.trim() && !pairChoices.length}<p role="status">No pairs match this search.</p>{/if}
	</div>
</dialog>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;
	label, .pair-search { display: flex; flex-direction: column; gap: 0.25rem; color: var(--muted); font-size: 0.82rem; min-width: 0; }
	.pair-search { padding-bottom: 12rem; }
</style>
