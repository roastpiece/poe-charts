<script lang="ts">
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import ComparisonChip from './ComparisonChip.svelte';

	const dialogTitle = $props.id();
	const descriptionId = `${dialogTitle}-description`;
	const hintId = `${dialogTitle}-hint`;
	let { open, options, hint, loading, comparisons, onadd, onremove, onclose }: {
		open: boolean; options: string[]; hint: string; loading: boolean;
		comparisons: { name: string; hue: number; error: string }[];
		onadd: (name: string) => void; onremove: (name: string) => void; onclose: () => void;
	} = $props();

	function addLeague(event: Event & { currentTarget: HTMLSelectElement }) {
		const name = event.currentTarget.value;
		if (name) onadd(name);
		event.currentTarget.value = '';
	}
</script>

<dialog class="sheet" use:modal={() => ({ open: open, close: onclose })} aria-labelledby={dialogTitle} aria-describedby={descriptionId}>
	<SheetHeading id={dialogTitle} title="Compare leagues" onclose={onclose} />
	<div class="content">
		<p class="note" id={descriptionId}>Overlay this pair’s price history from other leagues. The chart aligns the first recorded day for each league.</p>
		<label>Add a league
			<select disabled={!options.length || loading} value="" aria-describedby={hint ? hintId : undefined}
				onchange={addLeague}>
				<option value="">{options.length ? 'Choose a league…' : 'Unavailable'}</option>
				{#each options as name (name)}<option value={name}>{name}</option>{/each}
			</select>
		</label>
		{#if hint}<p class="note" id={hintId} role="status">{hint}</p>{/if}
		<div class="comparison-list">
			{#each comparisons as { name, hue, error } (name)}
				<ComparisonChip {name} {hue} {error} onremove={() => onremove(name)} />
			{/each}
		</div>
	</div>
</dialog>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;
	label { display: flex; flex-direction: column; gap: 0.25rem; }
	.comparison-list { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.5rem; }
	label, .note { color: var(--muted); font-size: 0.82rem; }
	.note { margin: 0 0 0.55rem; }
	label + .note { margin: 0.55rem 0 0; }
</style>
