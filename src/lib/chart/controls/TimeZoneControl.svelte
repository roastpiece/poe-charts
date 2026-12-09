<script lang="ts">
	let { value, disabled, options, onchange }: { value: string; disabled?: boolean; options: string[]; onchange: (value: string) => void } = $props();
</script>

<label>Timezone
	<select {value} {disabled} onchange={(event) => onchange(event.currentTarget.value)}>
		{#each options as zone (zone)}<option value={zone}>{zone}</option>{/each}
	</select>
</label>

<style lang="scss">
	label { display: flex; flex-direction: column; gap: 0.25rem; color: var(--muted); font-size: 0.82rem; min-width: 0; }
	select { max-width: 100%; }
</style>
