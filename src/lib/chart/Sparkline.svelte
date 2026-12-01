<script lang="ts">
	import {
		ColorType,
		CrosshairMode,
		LineSeries,
		createChart,
		type UTCTimestamp
	} from 'lightweight-charts';
	import { onMount } from 'svelte';

	/** Full spark height represents at least this fraction of the price level. */
	const SPARKLINE_MIN_SPAN = 0.1;

	let {
		points,
		up
	}: {
		points: Array<{ time: number; value?: number }>;
		up: boolean;
	} = $props();

	let container: HTMLDivElement | undefined = $state();
	let hint: HTMLButtonElement | undefined = $state();
	let tip = $state(false);
	let tipStyle = $state('');

	const hasGap = $derived(points.some((point) => point.value == null));

	const showTip = () => {
		const box = hint?.getBoundingClientRect();
		if (!box) return;
		const width = 220;
		const left = Math.max(8, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - 8));
		const below = box.bottom + 8;
		const placeAbove = below + 44 > window.innerHeight;
		tipStyle = `left:${left}px;top:${placeAbove ? box.top - 8 : below}px;width:${width}px;transform:${placeAbove ? 'translateY(-100%)' : 'none'}`;
		tip = true;
	};

	const hideTip = () => {
		tip = false;
	};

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
			color: up ? '#22c55e' : '#ef4444',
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
		<button
			type="button"
			class="gap-hint"
			aria-label="No trades happened during some of this time"
			bind:this={hint}
			onpointerenter={showTip}
			onpointerleave={hideTip}
			onfocus={showTip}
			onblur={hideTip}
		>
			<svg viewBox="0 0 16 16" aria-hidden="true">
				<circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.25" />
				<path d="M8 7.15v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				<circle cx="8" cy="4.55" r="0.75" fill="currentColor" />
			</svg>
		</button>
	{/if}
</div>
{#if tip}
	<span class="gap-tip" style={tipStyle}>No trades happened during some of this time.</span>
{/if}

<style>
	.spark-wrap {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		vertical-align: middle;
	}

	.spark {
		display: inline-block;
		width: 6.5rem;
		height: 1.75rem;
		pointer-events: none;
		vertical-align: middle;
	}

	.gap-hint {
		display: inline-flex;
		flex: none;
		padding: 0;
		border: 0;
		background: none;
		color: #94a3b8;
		cursor: help;
	}

	.gap-hint svg {
		width: 0.85rem;
		height: 0.85rem;
	}

	.gap-hint:hover,
	.gap-hint:focus-visible {
		color: #e2e8f0;
	}

	.gap-hint:focus-visible {
		outline: 1px solid #7dd3fc;
		outline-offset: 2px;
		border-radius: 999px;
	}

	.gap-tip {
		position: fixed;
		z-index: 30;
		margin: 0;
		padding: 0.35rem 0.5rem;
		border: 1px solid #334155;
		border-radius: 0.35rem;
		background: #0f172a;
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
		color: #e2e8f0;
		font-size: 0.75rem;
		line-height: 1.35;
		pointer-events: none;
	}
</style>
