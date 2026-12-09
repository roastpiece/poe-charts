<script lang="ts">
	import {
		indicatorFields, indicatorLabel, type ChartIndicator, type SettingValue
	} from '#lib/chart/indicatorSettings.ts';
	import IndicatorField from './IndicatorField.svelte';
	import IndicatorTypeControl from './IndicatorTypeControl.svelte';
	import type { IndicatorType } from '#lib/chart/types.ts';

	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';


	const dialogTitle = $props.id();
	let { indicator, onclose, onchange, ontypechange }: {
		indicator: ChartIndicator | undefined;
		onclose: () => void;
		onchange: (key: string, value: SettingValue) => void;
		ontypechange: (type: IndicatorType) => void;
	} = $props();
</script>

<dialog class="sheet" use:modal={() => ({ open: Boolean(indicator), close: onclose })} aria-labelledby={dialogTitle}>
	<SheetHeading id={dialogTitle} title={indicator ? indicatorLabel(indicator) : 'Indicator settings'} onclose={onclose} />
	<div class="content">
		{#if indicator}
			<div class="fields">
				{#if 'placement' in indicator}
					<IndicatorTypeControl value={indicator.type} onchange={ontypechange} />
				{/if}
				{#each indicatorFields(indicator) as field (field.key)}
					{#if !field.when || field.when(indicator)}
						<IndicatorField {field} {indicator} {onchange} />
					{/if}
				{/each}
			</div>
		{/if}
	</div>
</dialog>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;

	.fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem; }

	@media (max-width: 499px) { .fields { grid-template-columns: 1fr; } }
</style>
