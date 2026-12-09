<script lang="ts">
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import ChartAction from './ChartAction.svelte';
	import ChartStyleControl from './ChartStyleControl.svelte';
	import ChartToggle from './ChartToggle.svelte';
	import TimeZoneControl from './TimeZoneControl.svelte';
	import type { ChartMode } from '#lib/chart/types.ts';

	const dialogTitle = $props.id();
	let { open, mobile, disabled, timeZone, timeZoneOptions, chartMode, autoReverse, showPastLeagues,
		onclose, ontimechange, onmodechange, onautoreverse, onshowpast, onrefresh, onimportdrawings, onexportdrawings }: {
		open: boolean; mobile: boolean; disabled: boolean; timeZone: string; timeZoneOptions: string[]; chartMode: ChartMode;
		autoReverse: boolean; showPastLeagues: boolean; onclose: () => void; ontimechange: (zone: string) => void;
		onmodechange: (mode: ChartMode) => void; onautoreverse: (active: boolean) => void; onshowpast: (active: boolean) => void;
		onrefresh: () => void; onimportdrawings: () => void; onexportdrawings: () => void;
	} = $props();
</script>

<dialog class="sheet" use:modal={() => ({ open: open, close: onclose })} aria-labelledby={dialogTitle}>
	<SheetHeading id={dialogTitle} title="Chart settings" onclose={onclose} />
	<div class="content">
		<div class="settings-grid">
			<TimeZoneControl value={timeZone} options={timeZoneOptions} onchange={ontimechange} />
			<ChartStyleControl value={chartMode} onchange={onmodechange} />
			<ChartToggle label="Automatically reverse rates below 1" checked={autoReverse} onchange={onautoreverse} />
			<ChartToggle label="Show past leagues in the league picker" checked={showPastLeagues} onchange={onshowpast} />
		</div>
		<div class="settings-actions">
			<ChartAction label="Refresh chart" {disabled} onclick={onrefresh} />
			{#if !mobile}
				<ChartAction label="Import drawings" {disabled} onclick={onimportdrawings} />
				<ChartAction label="Export drawings" {disabled} onclick={onexportdrawings} />
			{/if}
		</div>
	</div>
</dialog>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;

	.settings-grid { display: grid; gap: 0.8rem; }
	.settings-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.9rem; }
</style>
