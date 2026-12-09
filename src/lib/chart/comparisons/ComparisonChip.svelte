<script lang="ts">
	let { name, hue, error, onremove }: { name: string; hue: number; error: string; onremove: () => void } = $props();
</script>

<button type="button" style:border-color={'hsl(' + hue + ', 85%, 72%)'} onclick={onremove}
	aria-label={'Remove ' + name + ' comparison'}>{name} ×</button>
{#if error}<small role="status">{name} — {error}</small>{/if}

<style lang="scss">
	button {
		border: 1px solid;
		border-radius: 0.4rem;
		background: #172033;
		color: #e2e8f0;
		cursor: pointer;
		padding: 0.22rem 0.45rem;
	}
	small { color: #fca5a5; }
</style>
