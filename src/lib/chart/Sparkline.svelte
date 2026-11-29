<script lang="ts">
	import {
		ColorType,
		CrosshairMode,
		LineSeries,
		createChart,
		type UTCTimestamp
	} from 'lightweight-charts';
	import { onMount } from 'svelte';

	let {
		points,
		up
	}: {
		points: Array<{ time: number; value: number }>;
		up: boolean;
	} = $props();

	let container: HTMLDivElement | undefined = $state();

	onMount(() => {
		const element = container;
		if (!element || points.length < 2) return;

		const chart = createChart(element, {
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

		const series = chart.addSeries(LineSeries, {
			color: up ? '#22c55e' : '#ef4444',
			lineWidth: 2,
			priceLineVisible: false,
			lastValueVisible: false,
			crosshairMarkerVisible: false
		});

		series.setData(
			points.map((point) => ({
				time: point.time as UTCTimestamp,
				value: point.value
			}))
		);
		chart.timeScale().fitContent();

		return () => {
			chart.remove();
		};
	});
</script>

<div class="spark" bind:this={container}></div>

<style>
	.spark {
		display: inline-block;
		width: 6.5rem;
		height: 1.75rem;
		pointer-events: none;
		vertical-align: middle;
	}
</style>
