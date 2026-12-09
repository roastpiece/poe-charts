<script lang="ts">
	let { label, active, onclick }: { label: string; active: boolean; onclick: () => void } = $props();
</script>

<button type="button" aria-pressed={active} {onclick}>{label}</button>

<style lang="scss">
	button[aria-pressed="true"] { color: var(--accent); }
</style>
