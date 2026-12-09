<script lang="ts">
	import { tick } from 'svelte';

	let {
		text,
		label = 'More information',
		width = 220
	}: {
		text: string;
		label?: string;
		width?: number;
	} = $props();

	let trigger: HTMLButtonElement | undefined = $state();
	let tooltip: HTMLSpanElement | undefined = $state();
	let visible = $state(false);
	let tooltipStyle = $state('');

	const positionTooltip = async () => {
		const box = trigger?.getBoundingClientRect();
		if (!box) return;

		visible = true;
		await tick();

		const safeWidth = Math.min(width, window.innerWidth - 16);
		const left = Math.max(8, Math.min(box.left + box.width / 2 - safeWidth / 2, window.innerWidth - safeWidth - 8));
		const tooltipHeight = tooltip?.getBoundingClientRect().height ?? 44;
		const below = box.bottom + 8;
		const placeAbove = below + tooltipHeight > window.innerHeight;
		tooltipStyle = `left:${left}px;top:${placeAbove ? box.top - 8 : below}px;width:${safeWidth}px;transform:${placeAbove ? 'translateY(-100%)' : 'none'}`;
	};

	const hideTooltip = () => {
		visible = false;
	};
</script>

<button
	type="button"
	class="hint"
	aria-label={`${label}: ${text}`}
	bind:this={trigger}
	onpointerenter={positionTooltip}
	onclick={positionTooltip}
	onkeydown={(event) => { if (event.key === 'Escape' && visible) { event.preventDefault(); event.stopPropagation(); hideTooltip(); } }}
	onpointerleave={hideTooltip}
	onfocus={positionTooltip}
	onblur={hideTooltip}
>
	<svg viewBox="0 0 16 16" aria-hidden="true">
		<circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.25" />
		<path d="M8 7.15v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
		<circle cx="8" cy="4.55" r="0.75" fill="currentColor" />
	</svg>
</button>

{#if visible}
	<span class="hint-tip" role="tooltip" style={tooltipStyle} bind:this={tooltip}>{text}</span>
{/if}

<style lang="scss">
	.hint {
		display: inline-flex;
		min-height: 0;
		flex: none;
		padding: 0;
		border: 0;
		background: none;
		color: var(--muted);
		cursor: help;
	}

	.hint svg {
		width: 0.85rem;
		height: 0.85rem;
	}

	.hint:hover,
	.hint:focus-visible {
		color: var(--text);
	}

	.hint:focus-visible {
		outline: 1px solid var(--accent);
		outline-offset: 2px;
		border-radius: 999px;
	}

	.hint-tip {
		position: fixed;
		z-index: 30;
		box-sizing: border-box;
		margin: 0;
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: 0.35rem;
		background: var(--surface-raised);
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
		color: var(--text);
		font-size: 0.75rem;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 1.35;
		text-align: left;
		text-transform: none;
		white-space: pre-line;
		pointer-events: none;
	}
</style>
