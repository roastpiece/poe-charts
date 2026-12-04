<script lang="ts">
	import { untrack } from 'svelte';
	import type { Realm } from '#lib/common/realm.ts';
	import { buildChartSeries } from './candles';
	import { comparisonRanges, dayOffset } from './comparisonRange';
	import type PriceChart from './PriceChart.svelte';
	import { mergeRanges, type CoveredRange } from './seriesCache';
	import { SeriesLoader } from './seriesLoad';
	import type { ChartMode, MarketSeriesEntry, PairHistory } from './types';

	let { realm, history, mainFirst, base, quote, reverse, hours, mode, window, hue, chart, onloadingchange, onforwardempty, onremove }: {
		realm: Realm; history: PairHistory; mainFirst: number; base: string; quote: string;
		reverse: boolean; hours: number; mode: ChartMode; window: [number, number] | null;
		hue: number; chart: PriceChart; onloadingchange: (loading: boolean) => void;
		onforwardempty: (end: number, latest: number) => void; onremove: () => void;
	} = $props();
	let entries = $state.raw<MarketSeriesEntry[]>([]);
	let error = $state('');
	const offset = $derived(dayOffset(mainFirst, history.first));

	const file = $derived(history.file);
	const series = $derived.by(() => ({
		realm,
		file,
		offset,
		loader: new SeriesLoader(),
		covered: [] as CoveredRange[],
		checkedThrough: undefined as number | undefined
	}));

	$effect(() => {
		const current = series;
		const { loader, offset: shift } = current;
		const market = history;
		const targetWindow = window;
		// Only an empty extension of a previously loaded window ends forward paging.
		const checkedThrough = current.checkedThrough;
		const ranges = [...comparisonRanges(market, shift, targetWindow, current.covered)];
		const version = loader.bump();
		const setLoading = untrack(() => onloadingchange);
		const stopForward = untrack(() => onforwardempty);
		error = '';
		if (ranges.length) untrack(() => setLoading(true));

		void (async () => {
			try {
				for (const [start, end] of ranges) {
					const result = await loader.fetchRange(current.realm, market.league, current.file, market.last, start, end,
						{ currentRequestVersion: version }, { onError: message => { error = message; }, onPublish: () => {} });
					if (!result || version !== loader.requestVersion) return;
					current.covered = mergeRanges([...current.covered, [start, end]]);
				}
				entries = Array.from(loader.entries.values(), entry => ({ ...entry, timestamp: entry.timestamp + shift }));
				if (targetWindow) {
					const requestedEnd = targetWindow[1] - shift;
					current.checkedThrough = Math.max(checkedThrough ?? requestedEnd, requestedEnd);
					if (checkedThrough != null && ranges.some(([, end]) => end > checkedThrough) &&
						!entries.some(entry => entry.timestamp > checkedThrough + shift)) {
						untrack(() => stopForward(checkedThrough + shift, market.last));
					}
				}
			} finally {
				if (version === loader.requestVersion && ranges.length) setLoading(false);
			}
		})();

		return () => {
			loader.bump();
			if (ranges.length) setLoading(false);
		};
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
