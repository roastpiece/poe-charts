<script lang="ts">
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import Hint from '#lib/Hint.svelte';
	import ChartAction from '#lib/chart/controls/ChartAction.svelte';
	import IndicatorTypeControl from './IndicatorTypeControl.svelte';
	import IndicatorToggle from './IndicatorToggle.svelte';
	import IndicatorLegend from './IndicatorLegend.svelte';
	import { type ChartIndicator } from '#lib/chart/indicatorSettings.ts';
	import type { IndicatorConfig, IndicatorType, MarketIndicatorConfig, MarketIndicatorType } from '#lib/chart/types.ts';

	const dialogTitle = $props.id();
	const stockRangeDescription = `${dialogTitle}-stock-range`;
	const stockActivityDescription = `${dialogTitle}-stock-activity`;
	let { open, indicatorConfigs, marketIndicatorConfigs, onclose, onaddindicator, onaddmarketindicator,
		onconfigureindicator, ontoggleindicator, onremoveindicator }: {
		open: boolean; indicatorConfigs: IndicatorConfig[]; marketIndicatorConfigs: MarketIndicatorConfig[];
		onclose: () => void; onaddindicator: (type: IndicatorType) => void; onaddmarketindicator: (type: MarketIndicatorType) => void;
		onconfigureindicator: (indicator: ChartIndicator) => void; ontoggleindicator: (indicator: ChartIndicator) => void;
		onremoveindicator: (indicator: ChartIndicator) => void;
	} = $props();
	let pendingIndicatorType = $state<IndicatorType>('simple-moving-average');
	const MARKET_DATA_HINT =
		'Depth Index: log-scaled combined stock. Compare this pair with its own history, not with other pairs.\n\n' +
		'Turnover: traded volume relative to available stock; higher values mean inventory changed hands faster.\n\n' +
		'Stock Imbalance: price-normalized difference between the two currencies’ stock. It is experimental, not a directional signal.\n\n' +
		'All values are historical hourly aggregates and should be read as market-state context, not predictions.';
	const toggleQuickMarketIndicator = (type: 'stock-range' | 'stock-activity') => {
		const indicator = marketIndicatorConfigs.find((entry) => entry.type === type);
		if (indicator) onremoveindicator(indicator);
		else onaddmarketindicator(type);
	};
</script>

<dialog class="sheet" use:modal={() => ({ open: open, close: onclose })} aria-labelledby={dialogTitle}>
	<SheetHeading id={dialogTitle} title="Indicators" onclose={onclose} />
	<div class="content">
	<div class="indicators">
	<section class="indicator-toolbar market-toolbar">
		<div class="indicator-toolbar-main">
			<div class="toolbar-label-row">
				<h3 class="toolbar-label">Market measures</h3>
				<Hint
					label="How to interpret market data indicators"
					text={MARKET_DATA_HINT}
					width={340}
				/>
			</div>
			<div class="market-quick-actions">
				<div class="market-quick-action">
					<IndicatorToggle label="Stock Range" describedBy={stockRangeDescription}
						active={marketIndicatorConfigs.some((entry) => entry.type === 'stock-range')} onclick={() => toggleQuickMarketIndicator('stock-range')} />
					<p id={stockRangeDescription}>Lowest and highest available stock recorded each hour.</p>
				</div>
				<div class="market-quick-action">
					<IndicatorToggle label="Stock Activity" describedBy={stockActivityDescription}
						active={marketIndicatorConfigs.some((entry) => entry.type === 'stock-activity')} onclick={() => toggleQuickMarketIndicator('stock-activity')} />
					<p id={stockActivityDescription}>How much stock changed within the hour relative to its midpoint.</p>
				</div>
			</div>
			<div class="market-add-actions">
				<ChartAction onclick={() => onaddmarketindicator('depth-index')} label="+ Depth" />
				<ChartAction onclick={() => onaddmarketindicator('turnover')} label="+ Turnover" />
				<ChartAction onclick={() => onaddmarketindicator('stock-imbalance')} label="+ Imbalance*" />
			</div>
			<p class="draw-help">Market-state measures from hourly stock and volume. * Experimental, not a trading signal.</p>
		</div>

		{#if marketIndicatorConfigs.length > 0}
			<div class="indicator-chip-row">
				{#each marketIndicatorConfigs as indicator (indicator.id)}
					<IndicatorLegend {indicator} onconfigure={() => { onclose(); onconfigureindicator(indicator); }}
						ontoggle={() => ontoggleindicator(indicator)} onremove={() => onremoveindicator(indicator)} />
				{/each}
			</div>
		{/if}
	</section>

	<section class="indicator-toolbar">
		<div class="indicator-toolbar-main indicator-toolbar-group">
			<h3 class="toolbar-label">Technical indicators</h3>
			<div class="toolbar-fields indicator-fields">
				<IndicatorTypeControl value={pendingIndicatorType} showLabel={false} onchange={(type) => { pendingIndicatorType = type; }} />
				<ChartAction onclick={() => onaddindicator(pendingIndicatorType)} label="+ Add" />
			</div>
		</div>

		{#if indicatorConfigs.length > 0}
			<div class="indicator-chip-row">
				{#each indicatorConfigs as indicator (indicator.id)}
					<IndicatorLegend {indicator} onconfigure={() => { onclose(); onconfigureindicator(indicator); }}
						ontoggle={() => ontoggleindicator(indicator)} onremove={() => onremoveindicator(indicator)} />
				{/each}
			</div>
		{/if}
	</section>

	</div>
	</div>
</dialog>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;
	.indicators { display: grid; gap: 0.8rem; }
	.indicator-toolbar .indicator-toolbar-main, .indicator-chip-row { display: grid; gap: 0.42rem; min-width: 0; }
	.indicator-chip-row { gap: 0.2rem; }
	.indicator-toolbar-main { background: var(--surface-raised); border: var(--panel-border); padding: 0.5rem; border-radius: var(--panel-radius); }
	.toolbar-label-row, .toolbar-fields, .market-add-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
	.market-quick-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); gap: 0.5rem; }
	.market-quick-action { display: grid; justify-items: start; align-content: start; gap: 0.25rem; }
	.market-quick-action p { margin: 0; color: var(--muted); font-size: 0.8rem; }
	.toolbar-label { margin: 0; font-size: 0.83rem; color: var(--muted); }
</style>
