<script lang="ts">
	let { label, hint, active = false, onclick }: {
		label: string; hint?: string; active?: boolean; onclick: () => void;
	} = $props();
</script>

<button type="button" class={['fly-item', { active }]} {onclick}>
	<span>{label}</span>
	{#if hint}<span class="hint">{hint}</span>{/if}
</button>

<style lang="scss">
	.fly-item {
		display: flex;
		align-items: center;
		gap: 16px;
		width: 100%;
		height: 34px;
		padding: 0 16px;
		border: 0;
		border-radius: 0;
		background: none;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		white-space: nowrap;
		font: inherit;
		font-weight: 400;
	}

	.fly-item:hover {
		background: var(--surface-hover);
	}

	.fly-item.active {
		color: var(--accent);
	}

	.fly-item .hint {
		margin-left: auto;
		font-size: 11px;
		color: var(--muted);
	}

	@media (max-width: 899px) { .fly-item { white-space: normal; min-height: 34px; height: auto; } }
</style>
