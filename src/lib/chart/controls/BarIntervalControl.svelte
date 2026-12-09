<script lang="ts">
	import { BAR_SIZE_OPTIONS } from '#lib/chart/ranges.ts';
	let { value, disabled, onchange }: { value: number; disabled?: boolean; onchange: (value: number) => void } = $props();
</script>

<label>Bar interval
	<select {value} {disabled} onchange={(event) => onchange(Number(event.currentTarget.value))}>
		{#each BAR_SIZE_OPTIONS as { value, label } (value)}<option {value}>{label}</option>{/each}
	</select>
</label>

<style lang="scss">
	label { display: flex; align-items: center; gap: 0.25rem; color: var(--muted); font-size: 0.82rem; min-width: 0; }
	select { max-width: 100%; }
	@media (max-width: 499px) { label { flex-direction: column; align-items: flex-start; } }
	select { min-height: 1.85rem; padding: 0.2rem 0.45rem; font-size: 0.79rem; }
</style>
