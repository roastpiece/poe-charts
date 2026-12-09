<script lang="ts">
	import type { ChartMode } from '#lib/chart/types.ts';
	let { value, disabled, onchange }: { value: ChartMode; disabled?: boolean; onchange: (value: ChartMode) => void } = $props();
</script>

<label>Chart style
	<select {value} {disabled} onchange={(event) => onchange(event.currentTarget.value as ChartMode)}>
		<option value="midpoint-range">Midpoint + Range</option>
				<option value="synthetic-candles">Synthetic Candles</option>
				<option value="raw-range-candles">Raw High/Low Candles</option>
	</select>
</label>

<style lang="scss">
	label { display: flex; flex-direction: column; gap: 0.25rem; color: var(--muted); font-size: 0.82rem; min-width: 0; }
	select { max-width: 100%; }
</style>
