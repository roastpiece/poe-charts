<script lang="ts">
	import DrawingToolButton from './DrawingToolButton.svelte';
	let { title, anchor, ontoggleanchor, onhide, onremove }: {
		title: string; anchor?: { id: string; anchored: boolean };
		ontoggleanchor: (id: string) => void; onhide: () => void; onremove: () => void;
	} = $props();

</script>

<div class="draw-selbar">
	<span class="title">{title}</span>
	{#if anchor}
		<DrawingToolButton small active={anchor.anchored} icon="anchor"
			title={anchor.anchored ? 'Anchored: keeps its place on the pane (click to unanchor)' : 'Anchor drawing: keep its place on the pane when the chart scrolls'}
			onclick={() => ontoggleanchor(anchor.id)} />
	{/if}
	<DrawingToolButton small icon="eyeOff" title="Hide (the eye button’s menu shows it again)" onclick={onhide} />
	<DrawingToolButton small icon="trash" title="Remove" onclick={onremove} />
</div>

<style lang="scss">
	.draw-selbar {
		position: absolute;
		z-index: 10;
		top: 10px;
		left: calc(26px + 50%);
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 3px;
		background: var(--surface-raised);
		border-radius: 6px;
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
		pointer-events: auto;
	}

	.draw-selbar .title {
		padding: 0 10px;
		color: var(--muted);
		white-space: nowrap;
		font-size: 13px;
	}
</style>
