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

	type SeriesPoint = {
		time: UTCTimestamp;
		value: number;
	};

	type ApiResult = {
		points: Array<{ time: number; value: number }>;
		error?: string;
		details?: string;
	};
	type OAuthStatusResult = {
		ok?: boolean;
		error?: string;
		message?: string;
	};

	let chartContainer: HTMLDivElement;
	let chart: IChartApi | null = null;
	let series: ISeriesApi<'Area'> | null = null;

	let realm = $state('pc');
	let league = $state('Standard');
	let marketId = $state('chaos|divine');
	let hours = $state(1);
	let loading = $state(false);
	let error = $state('');
	let oauthLoading = $state(false);
	let oauthStatus = $state('');

	const renderChart = (points: SeriesPoint[]) => {
		if (!chartContainer) return;
		if (!chart || !series) return;
		series.setData(points);
		chart.timeScale().fitContent();
	};

	const loadData = async () => {
		loading = true;
		error = '';

		const query = new URLSearchParams({
			realm,
			league,
			marketId,
			hours: String(hours)
		});

		const response = await fetch(`/api/currency-exchange?${query.toString()}`);
		const payload = (await response.json()) as ApiResult;

		if (!response.ok) {
			error = payload.details ? `${payload.error}: ${payload.details}` : payload.error ?? 'Request failed.';
			loading = false;
			return;
		}

		if (!payload.points.length) {
			error =
				'No data returned for that pair/league in the selected time window. Try a different market or more hours.';
		}

		const chartPoints: SeriesPoint[] = payload.points.map((point) => ({
			time: point.time as UTCTimestamp,
			value: point.value
		}));
		renderChart(chartPoints);
		loading = false;
	};

	const authorizeCxapi = async () => {
		return;
		oauthLoading = true;
		oauthStatus = '';

		const response = await fetch('/api/oauth/cxapi-status');
		const payload = (await response.json()) as OAuthStatusResult;
		oauthStatus = response.ok
			? payload.message ?? 'OAuth authorization succeeded.'
			: payload.error ?? 'OAuth authorization failed.';
		oauthLoading = false;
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

		void loadData();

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
		Data source: <code>GET /currency-exchange[/&lt;realm&gt;][/&lt;id&gt;]</code>. This requires the
		<code>service:cxapi</code> OAuth scope. If configured, the server can fetch this token via OAuth
		client credentials automatically.
	</p>
	<p>
		Need full OAuth token operations? Open <a href="/tokens">Token Manager</a>.
	</p>
	<div class="oauth-actions">
		<button type="button" onclick={() => void authorizeCxapi()} disabled={oauthLoading}>
			{oauthLoading ? 'Authorizing...' : 'Authorize service:cxapi'}
		</button>
		<a href="https://www.pathofexile.com/developer/docs/authorization" target="_blank" rel="noreferrer">
			OAuth docs
		</a>
		<a href="https://www.pathofexile.com/developer" target="_blank" rel="noreferrer">
			Create/manage OAuth client
		</a>
	</div>
	{#if oauthStatus}
		<p class="oauth-status">{oauthStatus}</p>
	{/if}

	<form
		class="controls"
		onsubmit={(event) => {
			event.preventDefault();
			void loadData();
		}}
	>
		<label>
			Realm
			<select bind:value={realm}>
				<option selected value="">pc</option>
				<option value="xbox">xbox</option>
				<option value="sony">sony</option>
				<option value="poe2">poe2</option>
			</select>
		</label>

		<label>
			League
			<input bind:value={league} placeholder="Standard" />
		</label>

		<label>
			Market ID
			<input bind:value={marketId} placeholder="chaos|divine" />
		</label>

		<label>
			Hours
			<input type="number" min="1" max="168" bind:value={hours} />
		</label>

		<button disabled={loading} type="submit">{loading ? 'Loading...' : 'Refresh chart'}</button>
	</form>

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
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.75rem;
		align-items: end;
	}

	.oauth-actions {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		margin: 1rem 0;
		flex-wrap: wrap;
	}

	.oauth-actions a {
		color: #7dd3fc;
		text-decoration: none;
		font-size: 0.95rem;
	}

	.oauth-actions a:hover {
		text-decoration: underline;
	}

	.oauth-status {
		margin-top: 0;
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
