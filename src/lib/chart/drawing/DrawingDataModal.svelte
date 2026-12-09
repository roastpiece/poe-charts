<script lang="ts">
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import ChartAction from '#lib/chart/controls/ChartAction.svelte';

	const dialogTitle = $props.id();
	let { mode, exportText, onclose, onimport }: {
		mode: 'import' | 'export'; exportText: string; onclose: () => void;
		onimport: (text: string) => string | undefined;
	} = $props();

	let draft = $state('');
	let error = $state<string>();
	function importData() {
		error = onimport(draft);
		if (!error) onclose();
	}
</script>

<dialog class="sheet" use:modal={() => ({ open: true, close: onclose })} aria-labelledby={dialogTitle}>
	<SheetHeading id={dialogTitle} title={mode === 'export' ? 'Export drawings' : 'Import drawings'} onclose={onclose} />
	<div class="content">
		<label for="drawing-json">Drawing JSON</label>
		{#if mode === 'export'}
			<textarea id="drawing-json" value={exportText} readonly spellcheck="false"></textarea>
		{:else}
			<textarea id="drawing-json" bind:value={draft} spellcheck="false"></textarea>
		{/if}
		{#if error}<p role="alert">{error}</p>{/if}
		<div class="actions">
			{#if mode === 'import'}<ChartAction label="Import" disabled={!draft.trim()} onclick={importData} />{/if}
			<ChartAction label="Done" onclick={onclose} />
		</div>
	</div>
</dialog>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;
	label { display: block; margin-bottom: 0.4rem; color: var(--muted); }
	textarea {
		width: 100%;
		min-height: 12rem;
		max-height: 50dvh;
		resize: vertical;
		padding: 0.65rem;
		font: 0.85rem ui-monospace, monospace;
	}
	p { color: var(--text); }
	.actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.75rem; }
</style>
