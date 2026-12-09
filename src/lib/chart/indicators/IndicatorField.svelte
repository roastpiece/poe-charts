<script lang="ts">
	import { indicatorFields, settingValue, type ChartIndicator, type SettingValue } from '#lib/chart/indicatorSettings.ts';
	let { field, indicator, onchange }: {
		field: ReturnType<typeof indicatorFields>[number]; indicator: ChartIndicator;
		onchange: (key: string, value: SettingValue) => void;
	} = $props();
</script>

<label class={{ checkbox: field.input === 'checkbox' }}>
	{field.label}
	{#if field.input === 'select'}
		<select value={settingValue(indicator, field)} onchange={(event) => onchange(field.key, event.currentTarget.value)}>
			{#each field.options as { value, label } (value)}<option {value}>{label}</option>{/each}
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

<style lang="scss">
	label { display: grid; align-content: start; gap: 0.3rem; color: var(--muted); font-size: 0.85rem; }
	.checkbox { display: flex; align-items: center; justify-content: space-between; }
	input:not([type='checkbox']), select { width: 100%; min-height: 2rem; }
	input[type='color'] { padding: 0.15rem 0.3rem; background: var(--surface-raised); border: var(--panel-border); }
</style>
