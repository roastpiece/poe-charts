<script lang="ts">
	import { INDICATOR_TYPES } from '#lib/chart/indicatorSettings.ts';
	import type { IndicatorType } from '#lib/chart/types.ts';
	let { value, showLabel = true, onchange }: {
		value: IndicatorType; showLabel?: boolean; onchange: (type: IndicatorType) => void;
	} = $props();
</script>

<label>
	<span class={{ 'sr-only': !showLabel }}>Type</span>
	<select {value} onchange={(event) => onchange(event.currentTarget.value as IndicatorType)}>
		{#each INDICATOR_TYPES as { value: type, label } (type)}<option value={type}>{label}</option>{/each}
	</select>
</label>

<style lang="scss">
	label { display: grid; align-content: start; gap: 0.3rem; color: var(--muted); font-size: 0.85rem; }
	select { width: 100%; min-height: 2rem; }
</style>
