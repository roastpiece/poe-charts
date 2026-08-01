<script lang="ts">
	import { onMount } from 'svelte';
	import {
		AreaSeries,
		ColorType,
		createChart,
		type IChartApi,
		type ISeriesApi,
		type UTCTimestamp
	} from 'lightweight-charts';

	type MarketValues = {
		lowest_ratio: Record<string, number>;
		highest_ratio: Record<string, number>;
		volume_traded: Record<string, number>;
		highest_stock: Record<string, number>;
		lowest_stock: Record<string, number>;
	};

	type MarketSeriesEntry = {
		timestamp: number;
	} & MarketValues;

	type SeriesPoint = {
		time: UTCTimestamp;
		value: number;
	};

	type ApiResult = {
		marketId: string;
		marketFile: string;
		marketPair: [string, string];
		from: number;
		to: number;
		hours: number;
		data: MarketSeriesEntry[];
		error?: string;
	};

	type OptionsResult = {
		leagues: string[];
		league: string;
		marketOptions?: Array<{ value: string; label: string }>;
		marketFiles: string[];
		error?: string;
	};

	let chartContainer: HTMLDivElement;
	let chart: IChartApi | null = null;
	let series: ISeriesApi<'Area'> | null = null;

	let league = $state('Standard');
	let marketFile = $state('chaos-divine');
	let hours = $state(1);
	let loading = $state(false);
	let loadingOptions = $state(false);
	let error = $state('');
	let optionError = $state('');
	let leagueOptions = $state<string[]>([]);
	let marketFileOptions = $state<Array<{ value: string; label: string }>>([]);

	const getMidRatio = (entry: MarketSeriesEntry, baseCurrency: string): number | null => {
		const low = entry.lowest_ratio?.[baseCurrency];
		const high = entry.highest_ratio?.[baseCurrency];

		if (typeof low !== 'number' && typeof high !== 'number') return null;
		if (typeof low === 'number' && typeof high === 'number') {
			return (low + high) / 2;
		}

		return low ?? high ?? null;
	};

	const renderChart = (points: SeriesPoint[]) => {
		if (!chartContainer) return;
		if (!chart || !series) return;
		series.setData(points);
		chart.timeScale().fitContent();
	};

	const loadData = async () => {
		if (!marketFile) {
			error = 'No market file selected.';
			return;
		}

		loading = true;
		error = '';

		const query = new URLSearchParams({
			league,
			marketFile,
			hours: String(hours)
		});

		const response = await fetch(`/api/market-series?${query.toString()}`);
		const payload = (await response.json()) as ApiResult;

		if (!response.ok) {
			error = payload.error ?? 'Request failed.';
			loading = false;
			return;
		}

		if (!payload.data.length) {
			error =
				'No data returned for that pair/league in the selected time window. Try a different market or more hours.';
		}

		const baseCurrency = payload.marketPair[0]?.toLowerCase() ?? '';
		const chartPoints: SeriesPoint[] = payload.data
			.map((entry) => {
				const ratio = getMidRatio(entry, baseCurrency);
				if (ratio == null) return null;

				return {
					time: entry.timestamp as UTCTimestamp,
					value: ratio
				};
			})
			.filter((point): point is SeriesPoint => point !== null);

		renderChart(chartPoints);
		loading = false;
	};

	const loadOptions = async (nextLeague?: string) => {
		loadingOptions = true;
		optionError = '';

		const params = new URLSearchParams();
		if (nextLeague) params.set('league', nextLeague);

		const response = await fetch(`/api/market-options?${params.toString()}`);
		const payload = (await response.json()) as OptionsResult;

		if (!response.ok) {
			optionError = payload.error ?? 'Failed to load market options.';
			loadingOptions = false;
			return false;
		}

		leagueOptions = payload.leagues;
		league = payload.league;
		marketFileOptions =
			payload.marketOptions && payload.marketOptions.length > 0
				? payload.marketOptions
				: payload.marketFiles.map((entry) => ({ value: entry, label: entry }));

		if (!marketFileOptions.some((entry) => entry.value === marketFile)) {
			marketFile = marketFileOptions[0]?.value ?? '';
		}

		loadingOptions = false;
		return true;
	};

	const onLeagueChange = async () => {
		const loaded = await loadOptions(league);
		if (!loaded) return;
		if (!marketFile) {
			error = 'No market files available for selected league.';
			return;
		}
		void loadData();
	};

	onMount(() => {
		chart = createChart(chartContainer, {
			height: 420,
			layout: {
				background: { type: ColorType.Solid, color: '#0f172a' },
				textColor: '#cbd5e1'
			},
			grid: {
				vertLines: { color: '#1e293b' },
				horzLines: { color: '#1e293b' }
			},
			rightPriceScale: {
				borderColor: '#334155'
			},
			timeScale: {
				borderColor: '#334155',
				timeVisible: true
			}
		});

		series = chart.addSeries(AreaSeries, {
			topColor: 'rgba(14, 165, 233, 0.42)',
			bottomColor: 'rgba(14, 165, 233, 0.02)',
			lineColor: '#0ea5e9',
			lineWidth: 2
		});

		const resizeObserver = new ResizeObserver(() => {
			chart?.applyOptions({ width: chartContainer.clientWidth });
		});
		resizeObserver.observe(chartContainer);
		chart.applyOptions({ width: chartContainer.clientWidth });

		void (async () => {
			const loaded = await loadOptions();
			if (!loaded || !marketFile) return;
			await loadData();
		})();

		return () => {
			resizeObserver.disconnect();
			chart?.remove();
			chart = null;
			series = null;
		};
	});
</script>

<main class="page">
	<h1>Path of Exile Currency Exchange Chart</h1>
	<p>
		Data source: local market series files generated by the cache migration pipeline.
	</p>

	<form
		class="controls"
		onsubmit={(event) => {
			event.preventDefault();
			void loadData();
		}}
	>
		<label>
			League
			<select bind:value={league} onchange={() => void onLeagueChange()} disabled={loadingOptions}>
				{#each leagueOptions as option}
					<option value={option}>{option}</option>
				{/each}
			</select>
		</label>

		<label>
			Market Pair
			<select bind:value={marketFile} disabled={loadingOptions || marketFileOptions.length === 0}>
				{#each marketFileOptions as option}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
		</label>

		<label>
			Hours
			<input type="number" min="1" max="168" bind:value={hours} />
		</label>

		<button disabled={loading} type="submit">{loading ? 'Loading...' : 'Refresh chart'}</button>
	</form>
	{#if optionError}
		<p class="error">{optionError}</p>
	{/if}

	<div class="chart" bind:this={chartContainer}></div>
	{#if error}
		<p class="error">{error}</p>
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, sans-serif;
		background: #020617;
		color: #e2e8f0;
	}

	.page {
		max-width: 1100px;
		margin: 0 auto;
		padding: 2rem 1rem 3rem;
	}

	h1 {
		margin: 0;
		font-size: 1.75rem;
	}

	p {
		color: #94a3b8;
	}

	.controls {
		margin: 1.25rem 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.75rem;
		align-items: end;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.92rem;
		color: #cbd5e1;
	}

	input,
	select {
		background: #0f172a;
		color: #e2e8f0;
		border: 1px solid #334155;
		border-radius: 0.5rem;
		padding: 0.55rem 0.65rem;
		font-size: 0.95rem;
	}

	button {
		background: #0284c7;
		color: white;
		border: none;
		border-radius: 0.5rem;
		padding: 0.65rem 0.75rem;
		font-size: 0.95rem;
		cursor: pointer;
	}

	button[disabled] {
		opacity: 0.7;
		cursor: progress;
	}

	.chart {
		width: 100%;
		height: 420px;
		border: 1px solid #334155;
		border-radius: 0.5rem;
		overflow: hidden;
	}

	.error {
		color: #fca5a5;
	}

	@media (max-width: 900px) {
		.controls {
			grid-template-columns: 1fr 1fr;
		}
	}

	@media (max-width: 560px) {
		.controls {
			grid-template-columns: 1fr;
		}
	}
</style>
