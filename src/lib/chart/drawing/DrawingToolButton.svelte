<script lang="ts">
	import Icon from '#lib/ui/Icon.svelte';
	let { icon, title, active = false, open = false, more = false, small = false, onclick, onmenu }: {
		icon: string; title: string; active?: boolean; open?: boolean; more?: boolean; small?: boolean;
		onclick: (button: HTMLButtonElement) => void; onmenu?: (button: HTMLButtonElement) => void;
	} = $props();

	function activate(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
		if (onmenu && (event.target instanceof Element && event.target.classList.contains('more') || event.altKey)) {
			onmenu(event.currentTarget);
		} else {
			onclick(event.currentTarget);
		}
	}

</script>

<button type="button" class={['tool', { active, open, small }]} {title} aria-label={title}
	aria-haspopup={more ? 'menu' : undefined} aria-expanded={more ? open : undefined} onclick={activate}>
	<Icon name={icon} />
	{#if more}<span class="more"></span>{/if}
</button>

<style lang="scss">
	.tool {
		position: relative;
		width: 40px;
		height: 36px;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: 4px;
		background: none;
		color: var(--text);
		cursor: pointer;
		padding: 0;
	}

	.tool:hover,
	.tool.open {
		background: var(--surface-hover);
	}

	.tool.active {
		color: var(--accent);
	}

	.tool .more {
		position: absolute;
		right: 0;
		bottom: 0;
		width: 14px;
		height: 14px;
	}

	.tool .more::after {
		content: '';
		position: absolute;
		right: 2px;
		bottom: 2px;
		border-left: 4px solid transparent;
		border-bottom: 4px solid var(--muted);
		pointer-events: none;
	}

	.tool:hover .more::after {
		border-bottom-color: var(--text);
	}
	.tool.small { width: 34px; height: 30px; }
</style>
