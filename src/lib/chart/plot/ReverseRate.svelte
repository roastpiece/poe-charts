<script lang="ts">
	let { disabled, onclick }: { disabled: boolean; onclick: () => void } = $props();
</script>

<button type="button" {disabled} {onclick} title="Reverse the displayed exchange rate">Reverse</button>

<style lang="scss">
	button { border: 0; margin-left: 0.1rem; min-height: 1.5rem; padding: 0.1rem 0.35rem; font-size: 0.75rem; }
</style>
