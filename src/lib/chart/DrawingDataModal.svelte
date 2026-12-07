<script lang="ts">
	import Sheet from '#lib/Sheet.svelte';

	let {
		open,
		mode,
		text = $bindable(),
		error = '',
		onclose,
		onimport
	}: {
		open: boolean;
		mode: 'import' | 'export';
		text: string;
		error?: string;
		onclose: () => void;
		onimport: () => void;
	} = $props();
</script>

<Sheet {open} title={mode === 'export' ? 'Export drawings' : 'Import drawings'} {onclose}>
	<label for="drawing-json">Drawing JSON</label>
	<textarea id="drawing-json" bind:value={text} spellcheck="false" readonly={mode === 'export'}></textarea>
	{#if error}<p role="alert">{error}</p>{/if}
	<div class="actions">
		{#if mode === 'import'}
			<button type="button" onclick={onimport} disabled={!text.trim()}>Import</button>
		{/if}
		<button type="button" onclick={onclose}>Done</button>
	</div>
</Sheet>

<style>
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
