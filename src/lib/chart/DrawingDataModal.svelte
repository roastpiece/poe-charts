<script lang="ts">
	let {
		open,
		mode,
		text = $bindable(),
		onclose,
		onimport
	}: {
		open: boolean;
		mode: 'import' | 'export';
		text: string;
		onclose: () => void;
		onimport: () => void;
	} = $props();
</script>

{#if open}
	<div
		class="drawing-modal-backdrop"
		role="button"
		tabindex="0"
		onclick={(event) => {
			if (event.currentTarget === event.target) onclose();
		}}
		onkeydown={(event) => {
			if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				onclose();
			}
		}}
	>
		<div class="drawing-modal">
			<div class="drawing-modal-header">
				<h2>{mode === 'export' ? 'Export Drawings' : 'Import Drawings'}</h2>
				<button type="button" class="drawing-modal-close" onclick={() => onclose()}>x</button>
			</div>
			<textarea class="drawing-json" bind:value={text} placeholder="Drawing JSON" spellcheck="false"></textarea>
			<div class="drawing-modal-actions">
				{#if mode === 'import'}
					<button type="button" class="indicator-add-button" onclick={() => onimport()}>Import</button>
				{/if}
				<button type="button" class="indicator-add-button" onclick={() => onclose()}>Done</button>
			</div>
		</div>
	</div>
{/if}

<style>
	button {
		background: #0369a1;
		color: white;
		border: none;
		border-radius: 0.42rem;
		padding: 0.45rem 0.58rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.indicator-add-button {
		margin-left: 0;
		padding: 0.3rem 0.52rem;
		font-size: 0.75rem;
		border-radius: 0.34rem;
		background: #0ea5e9;
	}

	.drawing-json {
		width: 100%;
		min-height: 14rem;
		max-height: 52vh;
		resize: vertical;
		border: 1px solid #334155;
		border-radius: 0.5rem;
		background: #0a1020;
		color: #dbeafe;
		padding: 0.5rem 0.6rem;
		font-size: 0.78rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New',
			monospace;
	}

	.drawing-modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgba(2, 6, 23, 0.7);
	}

	.drawing-modal {
		width: min(760px, 95vw);
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.85rem;
		border-radius: 0.7rem;
		border: 1px solid #334155;
		background: #0b1220;
		box-shadow: 0 22px 55px rgba(2, 6, 23, 0.55);
	}

	.drawing-modal-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.drawing-modal-header h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: #dbeafe;
	}

	.drawing-modal-close {
		padding: 0.24rem 0.55rem;
		font-size: 0.85rem;
		line-height: 1;
		border-radius: 0.36rem;
		background: #1e293b;
	}

	.drawing-modal-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.45rem;
	}

	@media (max-width: 560px) {
		.drawing-json {
			min-height: 11rem;
		}

		.drawing-modal {
			width: 100%;
			max-width: none;
		}
	}
</style>
