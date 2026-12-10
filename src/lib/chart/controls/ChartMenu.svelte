<script lang="ts" module>
	export type ChartMenuAction = 'markets' | 'pair' | 'indicators' | 'settings' | 'drawings';
</script>

<script lang="ts">
	import Icon from '#lib/ui/Icon.svelte';

	let { mobile, marketsOpen, pairDisabled, indicatorsDisabled, onaction }: {
		mobile: boolean;
		marketsOpen: boolean;
		pairDisabled: boolean;
		indicatorsDisabled: boolean;
		onaction: (action: ChartMenuAction) => void;
	} = $props();

	const actions = $derived([
		{ action: 'markets', label: 'Pairs', icon: 'pairs', disabled: false },
		{ action: 'pair', label: 'Find pair', icon: 'search', disabled: pairDisabled },
		{ action: 'indicators', label: 'Indicators', icon: 'indicators', disabled: indicatorsDisabled },
		{ action: 'settings', label: 'Chart settings', icon: 'settings', disabled: false },
		...(mobile ? [{ action: 'drawings', label: 'Drawings', icon: 'Trend tools', disabled: false }] as const : [])
	] as const);
</script>

<div class={['chart-menu', { mobile }]} role="group" aria-label="Chart actions">
	{#each actions as { action, label, icon, disabled } (action)}
		<div class="menu-item">
			<button type="button" id={action === 'markets' ? 'chart-markets-toggle' : undefined} aria-label={label}
				aria-expanded={action === 'markets' ? marketsOpen : undefined}
				aria-controls={action === 'markets' ? 'chart-markets' : undefined}
				aria-haspopup={action !== 'markets' || mobile ? 'dialog' : undefined}
				{disabled} onclick={() => onaction(action)}>
				<Icon name={icon} size={24} />
			</button>
			<span class="menu-title" aria-hidden="true">{label}</span>
		</div>
	{/each}
</div>

<style lang="scss">
	.chart-menu {
		background: var(--surface);
		border: var(--panel-border);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.3rem;
		padding: 0.4rem 0.25rem;
	}
	.chart-menu.mobile {
		flex-direction: row;
		justify-content: space-evenly;
		padding: 0.25rem var(--page-gutter) max(0.25rem, env(safe-area-inset-bottom));
	}
	.menu-item { position: relative; }
	button {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		padding: 0;
		background: transparent;
		border: 1px solid transparent;
	}
	.mobile button { width: 2.75rem; height: 2.75rem; }
	button[aria-expanded='true'] {
		background: var(--accent-surface);
		border-color: var(--border);
		color: var(--accent);
	}
	.menu-title {
		pointer-events: none;
		visibility: hidden;
		position: absolute;
		top: 50%;
		right: calc(100% + 0.4rem);
		transform: translateY(-50%);
		z-index: 20;
		background: var(--surface-raised);
		border: var(--panel-border);
		border-radius: var(--control-radius);
		color: var(--text);
		padding: 0.24rem 0.45rem;
		font-size: 0.8rem;
		white-space: nowrap;
	}
	.mobile .menu-title { top: auto; right: 50%; bottom: calc(100% + 0.4rem); transform: translateX(50%); }
	.menu-item:focus-within:has(:focus-visible) .menu-title { visibility: visible; }
	@media (hover: hover) {
		.menu-item:hover .menu-title { visibility: visible; }
	}
</style>
