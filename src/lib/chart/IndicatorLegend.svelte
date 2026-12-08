<script lang="ts">
	import { indicatorLabel, type ChartIndicator } from './indicatorSettings';
	import { ICONS } from './drawing/icons';

	let { indicator, onconfigure, ontoggle, onremove }: {
		indicator: ChartIndicator;
		onconfigure: () => void;
		ontoggle: () => void;
		onremove: () => void;
	} = $props();

	const name = $derived(indicatorLabel(indicator));
	const visibilityAction = $derived(indicator.hidden ? 'Show' : 'Hide');
</script>

<div class="legend" class:hidden={indicator.hidden} role="group" aria-label={name} tabindex="-1"
	onpointerup={(event) => {
		if (event.pointerType === 'touch' && event.target instanceof Element && !event.target.closest('button')) {
			event.currentTarget.focus({ preventScroll: true });
		}
	}}>
	<span class="name" title={name}>{name}</span>
	<div class="actions">
		<button type="button" class="visibility" aria-label={`${visibilityAction} ${name}`}
			title={`${visibilityAction} ${name}`} onclick={ontoggle}>
			<span class="icon" aria-hidden="true">{@html indicator.hidden ? ICONS.eyeOff : ICONS.eye}</span>
		</button>
		<button type="button" aria-haspopup="dialog" aria-label={`Configure ${name}`} title={`Configure ${name}`} onclick={onconfigure}>
			<span class="icon" aria-hidden="true">{@html ICONS.settings}</span>
		</button>
		<button type="button" aria-label={`Remove ${name}`} title={`Remove ${name}`} onclick={onremove}>
			<span class="icon" aria-hidden="true">{@html ICONS.close}</span>
		</button>
	</div>
</div>

<style>
	.legend {
		width: fit-content; max-width: 100%; min-width: 0; display: flex; gap: 0.15rem; align-items: center;
		color: var(--text); border: 1px solid transparent;
		border-radius: 0.3rem; padding-inline: 0.3rem 0.1rem; font-size: 0.76rem;
	}
	.legend:not(:first-of-type) {
		margin-top: -0.15rem;
	}
	.legend:hover, .legend:focus-within { background: var(--chart-background); border-color: var(--control-border); }
	.name {
		min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
	}
	.hidden .name { color: var(--muted); opacity: 0.65; }
	.actions { display: flex; flex: none; gap: 0.15rem; }
	.actions button {
		display: grid; place-items: center; min-height: 1.25rem; min-width: 1.25rem;
		padding: 0 0.2rem; line-height: 1; background: transparent; border-color: transparent;
		opacity: 0; pointer-events: none;
	}
	.hidden .visibility { opacity: 0.65; pointer-events: auto; }
	.legend:hover .actions button, .legend:focus-within .actions button { opacity: 1; pointer-events: auto; }
	.actions button:hover, .actions button:focus-visible {
		background: var(--surface-hover);
	}
	.icon :global(svg) { display: block; width: 1.25rem; height: 1.25rem; }
</style>
