<script lang="ts">
	let { label, active, describedBy, onclick }: {
		label: string; active: boolean; describedBy: string; onclick: () => void;
	} = $props();
</script>

<button type="button" aria-pressed={active} aria-describedby={describedBy} {onclick}>{label}</button>

<style lang="scss">
	button[aria-pressed="true"] { color: var(--accent); }
</style>
