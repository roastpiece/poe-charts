<script lang="ts">
	import {
		INDICATOR_TYPES, indicatorFields, settingValue, type ChartIndicator, type SettingValue
	} from './indicatorSettings';
	import type { IndicatorType } from './types';

	let { indicator, onchange, ontypechange }: {
		indicator: ChartIndicator;
		onchange: (key: string, value: SettingValue) => void;
		ontypechange: (type: IndicatorType) => void;
	} = $props();
</script>

<div class="fields">
	{#if 'placement' in indicator}
		<label>
			Type
			<select value={indicator.type} onchange={(event) => ontypechange(event.currentTarget.value as IndicatorType)}>
				{#each INDICATOR_TYPES as { value, label }}<option {value}>{label}</option>{/each}
			</select>
		</label>
	{/if}
	{#each indicatorFields(indicator) as field (field.key)}
		{#if !field.when || field.when(indicator)}
			<label class:checkbox={field.input === 'checkbox'}>
				{field.label}
				{#if field.input === 'select'}
					<select value={settingValue(indicator, field)} onchange={(event) => onchange(field.key, event.currentTarget.value)}>
						{#each field.options as { value, label }}<option {value}>{label}</option>{/each}
					</select>
				{:else if field.input === 'number'}
					<input type="number" min={field.min} max={field.max} step={field.step}
						value={Number(settingValue(indicator, field))}
						onchange={(event) => {
							const input = event.currentTarget;
							onchange(field.key, input.valueAsNumber);
							input.valueAsNumber = Number(settingValue({ ...indicator, [field.key]: input.valueAsNumber }, field));
						}} />
				{:else if field.input === 'color'}
					<input type="color" value={String(settingValue(indicator, field))}
						onchange={(event) => onchange(field.key, event.currentTarget.value)} />
				{:else}
					<input type="checkbox" checked={settingValue(indicator, field) === true}
						onchange={(event) => onchange(field.key, event.currentTarget.checked)} />
				{/if}
			</label>
		{/if}
	{/each}
</div>

<style>
	.fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem; }
	label { display: grid; align-content: start; gap: 0.3rem; color: var(--muted); font-size: 0.85rem; }
	.checkbox { display: flex; align-items: center; justify-content: space-between; }
	input:not([type='checkbox']), select { width: 100%; min-height: 2rem; }
	input[type='color'] { padding: 0.15rem 0.3rem; background: var(--surface-raised); border: 1px solid var(--border); }
	@media (max-width: 499px) { .fields { grid-template-columns: 1fr; } }
</style>
