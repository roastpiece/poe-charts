<script lang="ts">
	let { label, checked, onchange }: { label: string; checked: boolean; onchange: (checked: boolean) => void } = $props();
</script>

<label>
	<input type="checkbox" {checked} onchange={(event) => onchange(event.currentTarget.checked)} />
	{label}
</label>

<style lang="scss">
	label { display: flex; align-items: center; gap: 0.25rem; color: var(--muted); font-size: 0.82rem; min-width: 0; }
</style>
