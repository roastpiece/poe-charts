<script lang="ts">
	import { untrack } from 'svelte';
	import type { Realm } from '#lib/common/realm.ts';
	import { buildChartSeries } from './candles';
	import { comparisonRanges, dayOffset } from './comparisonRange';
	import type PriceChart from './PriceChart.svelte';
	import { SeriesLoader } from './seriesLoad';
	import type { ChartMode, MarketSeriesEntry, PairHistory } from './types';

	let { realm, history, mainFirst, base, quote, reverse, hours, mode, window, hue, chart, onremove }: {
		realm: Realm; history: PairHistory; mainFirst: number; base: string; quote: string;
		reverse: boolean; hours: number; mode: ChartMode; window: [number, number] | null;
		hue: number; chart: PriceChart; onremove: () => void;
	} = $props();
	let entries = $state.raw<MarketSeriesEntry[]>([]);
	let error = $state('');
	const offset = $derived(dayOffset(mainFirst, history.first));

	$effect(() => {
		const loader = new SeriesLoader();
		const market = history;
		const currentRealm = realm;
		const shift = offset;
		const ranges = [...comparisonRanges(market, shift, window)];
		let active = true;
		error = '';
		void (async () => {
			for (const [start, end] of ranges) {
				const loaded = await loader.fetchRange(currentRealm, market.league, market.file, market.last, start, end,
					{ currentRequestVersion: 0 }, { onError: message => { error = message; }, onPublish: () => {} });
				if (!active || !loaded) return;
			}
			entries = Array.from(loader.entries.values(), entry => ({ ...entry, timestamp: entry.timestamp + shift }));
		})();
		return () => { active = false; loader.bump(); };
	});

	$effect(() => {
		const target = chart;
		const name = history.league;
		return () => target.removeComparison(name, untrack(() => window === null));
	});

	$effect(() => {
		const built = buildChartSeries({ entries, baseCurrency: base, quoteCurrency: quote,
			forcePairReverse: reverse, autoReverseIfQuoteLower: false, barSizeHours: hours });
		// The chart owns the active display mode. Redraw when its control changes.
		void mode;
		const target = chart, name = history.league, color = hue, fit = window === null;
		untrack(() => target.drawComparison(name, color, built.candles, built.volumes, fit));
	});
</script>

<button type="button" style:border-color={'hsl(' + hue + ', 85%, 72%)'} onclick={onremove}
	aria-label={'Remove ' + history.league + ' comparison'}>{history.league} ×</button>
{#if error}<small role="status">{history.league} — {error}</small>{/if}

<style>
	button {
		border: 1px solid;
		border-radius: 0.4rem;
		background: #172033;
		color: #e2e8f0;
		cursor: pointer;
		padding: 0.22rem 0.45rem;
	}
	small { color: #fca5a5; }
</style>
