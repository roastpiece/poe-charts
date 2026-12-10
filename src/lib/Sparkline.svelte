<script lang="ts">
	import {
		ColorType,
		CrosshairMode,
		LineSeries,
		createChart,
		type UTCTimestamp
	} from 'lightweight-charts';
	import { onMount } from 'svelte';
	import Hint from '#lib/Hint.svelte';

	/** Full spark height represents at least this fraction of the price level. */
	const SPARKLINE_MIN_SPAN = 0.1;

	let {
		points,
		change
	}: {
		points: Array<{ time: number; value?: number }>;
		change: number;
	} = $props();

	let container: HTMLDivElement | undefined = $state();

	const hasGap = $derived(points.some((point) => point.value == null));

	onMount(() => {
		const element = container;
		if (!element || points.length < 2) return;

		const chart = createChart(element, {
			autoSize: true,
			width: element.clientWidth || 104,
			height: element.clientHeight || 28,
			layout: {
				background: { type: ColorType.Solid, color: 'transparent' },
				attributionLogo: false
			},
			grid: {
				vertLines: { visible: false },
				horzLines: { visible: false }
			},
			leftPriceScale: { visible: false, borderVisible: false },
			rightPriceScale: { visible: false, borderVisible: false },
			timeScale: { visible: false, borderVisible: false },
			crosshair: { mode: CrosshairMode.Hidden },
			handleScroll: false,
			handleScale: false
		});

		const runs: Array<Array<{ time: number; value: number }>> = [];
		let run: Array<{ time: number; value: number }> = [];
		for (const point of points) {
			if (point.value == null) {
				if (run.length > 0) {
					runs.push(run);
					run = [];
				}
				continue;
			}
			run.push({ time: point.time, value: point.value });
		}
		if (run.length > 0) runs.push(run);

		const values = runs.flatMap((segment) => segment.map((point) => point.value));
		const lowest = Math.min(...values);
		const highest = Math.max(...values);
		const mid = (lowest + highest) / 2;
		const half = Math.max(highest - lowest, Math.abs(mid) * SPARKLINE_MIN_SPAN) / 2;

		const options = {
			color: change > 0 ? '#65e4a3' : change < 0 ? '#ff817d' : '#bdb3a3',
			lineWidth: 2 as const,
			priceLineVisible: false,
			lastValueVisible: false,
			crosshairMarkerVisible: false,
			autoscaleInfoProvider: () => ({
				priceRange: { minValue: mid - half, maxValue: mid + half }
			})
		};
		const holes = points
			.filter((point) => point.value == null)
			.map((point) => ({ time: point.time as UTCTimestamp }));

		// Whitespace is kept on the time scale, but a line series strokes across it.
		// Each continuous run is its own series so the stroke stops where samples stop.
		for (const [index, segment] of runs.entries()) {
			const series = chart.addSeries(LineSeries, options);
			const valued = segment.map((point) => ({
				time: point.time as UTCTimestamp,
				value: point.value
			}));
			series.setData(index === 0 ? [...valued, ...holes].sort((a, b) => a.time - b.time) : valued);
		}
		chart.timeScale().fitContent();

		return () => {
			chart.remove();
		};
	});
</script>

<div class="spark-wrap">
	<div class="spark" bind:this={container}></div>
	{#if hasGap}
		<Hint
			label="Why this sparkline has gaps"
			text="No trades happened during some of this time."
		/>
	{/if}
</div>

<style lang="scss">
	.spark-wrap {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		vertical-align: middle;
	}

	.spark {
		display: inline-block;
		width: clamp(2rem, 5vw, 6.5rem);
		height: 1.75rem;
		pointer-events: none;
		vertical-align: middle;
	}

	@media (max-width: 799px) {
		.spark-wrap { width: 100%; height: 100%; align-items: stretch; }
		.spark { flex: 1; width: auto; min-width: 0; height: auto; min-height: 2.4rem; overflow: hidden; }
		.spark canvas, .spark table { min-width: 0; max-width: 100%; }
	}
</style>
