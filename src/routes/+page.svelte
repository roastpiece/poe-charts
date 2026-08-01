<script lang="ts">
	import { onMount } from 'svelte';
	import {
		CandlestickSeries,
		ColorType,
		createChart,
		HistogramSeries,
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

	type CandlePoint = {
		time: UTCTimestamp;
		open: number;
		high: number;
		low: number;
		close: number;
	};

	type VolumePoint = {
		time: UTCTimestamp;
		value: number;
		color?: string;
	};

	type ApiResult = {
		marketId: string;
		marketFile: string;
		marketPair: [string, string];
		start: number;
		end: number;
		from?: number;
		to?: number;
		hours: number;
		data: MarketSeriesEntry[];
		error?: string;
	};

	type OptionsResult = {
		leagues: string[];
		league: string;
		marketPairs?: Array<{
			value: string;
			label: string;
			base: { key: string; path: string; label: string };
			quote: { key: string; path: string; label: string };
		}>;
		marketFiles: string[];
		error?: string;
	};

	type CurrencyOption = {
		key: string;
		path: string;
		label: string;
	};

	type MarketPairOption = {
		value: string;
		label: string;
		base: CurrencyOption;
		quote: CurrencyOption;
	};

	let priceChartContainer: HTMLDivElement;
	let priceChart: IChartApi | null = null;
	let priceSeries: ISeriesApi<'Candlestick'> | null = null;
	let volumeSeries: ISeriesApi<'Histogram'> | null = null;

	let league = $state('Allflame');
	let marketFile = $state('Metadata_Items_Currency_CurrencyRerollRare-Metadata_Items_Currency_CurrencyModValues');
	let hours = $state(72);
	let loading = $state(false);
	let loadingOptions = $state(false);
	let error = $state('');
	let optionError = $state('');
	let leagueOptions = $state<string[]>([]);
	let marketPairs = $state<MarketPairOption[]>([]);
	let baseCurrencyOptions = $state<CurrencyOption[]>([]);
	let quoteCurrencyOptions = $state<CurrencyOption[]>([]);
	let baseCurrencyKey = $state('Metadata_Items_Currency_CurrencyRerollRare');
	let quoteCurrencyKey = $state('Metadata_Items_Currency_CurrencyModValues');

	const AUTO_LOAD_MARGIN_SECONDS = 12 * 3600;
	const MIN_AUTO_LOAD_CHUNK_SECONDS = 24 * 3600;

	let activeBaseCurrency = '';
	let loadedStart: number | null = null;
	let loadedEnd: number | null = null;
	let requestVersion = 0;
	const loadedEntries = new Map<number, MarketSeriesEntry>();
	const inFlightRanges = new Set<string>();

	const uniqueByKey = <T extends { key: string }>(items: T[]): T[] => {
		const seen = new Set<string>();
		const result: T[] = [];
		for (const item of items) {
			if (seen.has(item.key)) continue;
			seen.add(item.key);
			result.push(item);
		}
		return result;
	};

	const getQuoteOptions = (baseKey: string): CurrencyOption[] => {
		return uniqueByKey(
			marketPairs
				.filter((pair) => pair.base.key === baseKey)
				.map((pair) => pair.quote)
				.sort((a, b) => a.label.localeCompare(b.label))
		);
	};

	const syncPairSelection = () => {
		if (marketPairs.length === 0) {
			baseCurrencyOptions = [];
			quoteCurrencyOptions = [];
			baseCurrencyKey = '';
			quoteCurrencyKey = '';
			marketFile = '';
			return;
		}

		baseCurrencyOptions = uniqueByKey(
			marketPairs.map((pair) => pair.base).sort((a, b) => a.label.localeCompare(b.label))
		);

		if (!baseCurrencyOptions.some((entry) => entry.key === baseCurrencyKey)) {
			baseCurrencyKey = baseCurrencyOptions[0]?.key ?? '';
		}

		quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
		if (!quoteCurrencyOptions.some((entry) => entry.key === quoteCurrencyKey)) {
			quoteCurrencyKey = quoteCurrencyOptions[0]?.key ?? '';
		}

		const selectedPair = marketPairs.find(
			(entry) => entry.base.key === baseCurrencyKey && entry.quote.key === quoteCurrencyKey
		);

		if (!selectedPair) {
			const firstForBase = marketPairs.find((entry) => entry.base.key === baseCurrencyKey) ?? marketPairs[0];
			baseCurrencyKey = firstForBase.base.key;
			quoteCurrencyKey = firstForBase.quote.key;
			marketFile = firstForBase.value;
			quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
			return;
		}

		marketFile = selectedPair.value;
	};

	const onBaseCurrencyChange = () => {
		quoteCurrencyOptions = getQuoteOptions(baseCurrencyKey);
		if (!quoteCurrencyOptions.some((entry) => entry.key === quoteCurrencyKey)) {
			quoteCurrencyKey = quoteCurrencyOptions[0]?.key ?? '';
		}
		syncPairSelection();
	};

	const onQuoteCurrencyChange = () => {
		syncPairSelection();
	};

	const getValueByKey = (record: Record<string, number> | undefined, key: string): number | undefined => {
		if (!record) return undefined;
		const direct = record[key];
		if (typeof direct === 'number') return direct;

		const targetKey = key.toLowerCase();
		for (const [entryKey, value] of Object.entries(record)) {
			if (entryKey.toLowerCase() === targetKey) return value;
		}

		return undefined;
	};

	const getRatioBounds = (entry: MarketSeriesEntry, baseCurrency: string): { low: number; high: number } | null => {
		const low = getValueByKey(entry.lowest_ratio, baseCurrency);
		const high = getValueByKey(entry.highest_ratio, baseCurrency);

		if (low == null && high == null) return null;
		if (low != null && high != null) {
			return low <= high ? { low, high } : { low: high, high: low };
		}

		const only = low ?? high;
		if (only == null) return null;
		return { low: only, high: only };
	};

	const renderCharts = (candles: CandlePoint[], volumes: VolumePoint[], fitContent = true) => {
		if (!priceChartContainer) return;
		if (!priceChart || !priceSeries || !volumeSeries) return;

		priceSeries.setData(candles);
		volumeSeries.setData(volumes);

		if (fitContent) {
			priceChart.timeScale().fitContent();
		}
	};

	const getChartHeight = (): number =>
		Math.max(420, priceChartContainer?.clientHeight || Math.floor(window.innerHeight - 250));

	const resetLoadedData = () => {
		loadedEntries.clear();
		loadedStart = null;
		loadedEnd = null;
		activeBaseCurrency = '';
		priceSeries?.setData([]);
		volumeSeries?.setData([]);
	};

	const toTimestampSeconds = (value: unknown): number | null => {
		if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value);
		if (typeof value === 'string') {
			const parsed = Date.parse(value);
			return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
		}
		if (value && typeof value === 'object' && 'year' in value && 'month' in value && 'day' in value) {
			const year = Number((value as { year: unknown }).year);
			const month = Number((value as { month: unknown }).month);
			const day = Number((value as { day: unknown }).day);
			if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
				return Math.floor(Date.UTC(year, month - 1, day) / 1000);
			}
		}

		return null;
	};

	const rebuildSeriesFromLoadedEntries = (fitContent = false) => {
		if (!activeBaseCurrency) return;

		const allEntries = Array.from(loadedEntries.values()).sort((a, b) => a.timestamp - b.timestamp);
		if (allEntries.length === 0) {
			renderCharts([], [], fitContent);
			loadedStart = null;
			loadedEnd = null;
			return;
		}

		loadedStart = allEntries[0].timestamp;
		loadedEnd = allEntries[allEntries.length - 1].timestamp;

		let previousClose: number | null = null;
		const chartPoints: CandlePoint[] = allEntries
			.map((entry) => {
				const bounds = getRatioBounds(entry, activeBaseCurrency);
				if (bounds == null) return null;

				const mid = (bounds.low + bounds.high) / 2;
				const open = previousClose ?? mid;
				const close = mid;
				const high = Math.max(bounds.high, open, close);
				const low = Math.min(bounds.low, open, close);
				previousClose = close;

				return {
					time: entry.timestamp as UTCTimestamp,
					open,
					high,
					low,
					close
				};
			})
			.filter((point): point is CandlePoint => point !== null);

		const volumePoints: VolumePoint[] = allEntries
			.map<VolumePoint | null>((entry) => {
				const volume = getValueByKey(entry.volume_traded, activeBaseCurrency);
				if (volume == null) return null;

				return {
					time: entry.timestamp as UTCTimestamp,
					value: volume,
					color: 'rgba(14, 165, 233, 0.65)'
				};
			})
			.filter((point): point is VolumePoint => point !== null);

		renderCharts(chartPoints, volumePoints, fitContent);
	};

	const fetchRange = async (
		start: number,
		end: number,
		options: { fitContent?: boolean; currentRequestVersion: number }
	): Promise<boolean> => {
		if (!marketFile) return false;
		if (start > end) return false;
		if (options.currentRequestVersion !== requestVersion) return false;

		const rangeKey = `${league}:${marketFile}:${start}:${end}`;
		if (inFlightRanges.has(rangeKey)) return false;
		inFlightRanges.add(rangeKey);

		try {
			const query = new URLSearchParams({
				league,
				marketFile,
				start: String(start),
				end: String(end)
			});

			const response = await fetch(`/api/market-series?${query.toString()}`);
			const payload = (await response.json()) as ApiResult;

			if (options.currentRequestVersion !== requestVersion) return false;

			if (!response.ok) {
				error = payload.error ?? 'Request failed.';
				return false;
			}

			activeBaseCurrency = payload.marketPair[0] ?? activeBaseCurrency;
			for (const entry of payload.data) loadedEntries.set(entry.timestamp, entry);

			rebuildSeriesFromLoadedEntries(Boolean(options.fitContent));
			return true;
		} finally {
			inFlightRanges.delete(rangeKey);
		}
	};

	const loadData = async () => {
		if (!marketFile) {
			error = 'No market file selected.';
			return;
		}

		loading = true;
		error = '';

		requestVersion += 1;
		const currentRequestVersion = requestVersion;
		resetLoadedData();

		const end = Math.floor(Date.now() / 1000);
		const start = end - hours * 3600;
		const loaded = await fetchRange(start, end, {
			fitContent: true,
			currentRequestVersion
		});

		if (loaded && loadedEntries.size === 0) {
			error =
				'No data returned for that pair/league in the selected time window. Try a different market or more hours.';
		}

		loading = false;
	};

	const maybeLoadMoreForVisibleRange = async () => {
		if (!priceChart || loading) return;
		if (loadedStart == null || loadedEnd == null) return;

		const visibleRange = priceChart.timeScale().getVisibleRange();
		if (!visibleRange) return;

		const visibleStart = toTimestampSeconds(visibleRange.from);
		const visibleEnd = toTimestampSeconds(visibleRange.to);
		if (visibleStart == null || visibleEnd == null) return;

		const currentRequestVersion = requestVersion;
		const chunkSeconds = Math.max(hours * 3600, MIN_AUTO_LOAD_CHUNK_SECONDS);

		if (visibleStart <= loadedStart + AUTO_LOAD_MARGIN_SECONDS) {
			const extraEnd = loadedStart - 3600;
			const extraStart = extraEnd - chunkSeconds;
			if (extraStart <= extraEnd) {
				await fetchRange(extraStart, extraEnd, {
					fitContent: false,
					currentRequestVersion
				});
			}
		}

		if (visibleEnd >= loadedEnd - AUTO_LOAD_MARGIN_SECONDS) {
			const extraStart = loadedEnd + 3600;
			const extraEnd = extraStart + chunkSeconds;
			await fetchRange(extraStart, extraEnd, {
				fitContent: false,
				currentRequestVersion
			});
		}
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
		marketPairs = payload.marketPairs ?? [];
		if (marketPairs.length === 0) {
			marketPairs = payload.marketFiles
				.map((entry) => {
					const separatorIndex = entry.indexOf('-');
					if (separatorIndex <= 0 || separatorIndex >= entry.length - 1) return null;
					const left = entry.slice(0, separatorIndex);
					const right = entry.slice(separatorIndex + 1);
					return {
						value: entry,
						label: entry,
						base: { key: left, path: left.replaceAll('_', '/'), label: left },
						quote: { key: right, path: right.replaceAll('_', '/'), label: right }
					};
				})
				.filter((entry): entry is MarketPairOption => entry !== null);
		}

		syncPairSelection();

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
		priceChart = createChart(priceChartContainer, {
			height: getChartHeight(),
			layout: {
				background: { type: ColorType.Solid, color: '#0f172a' },
				textColor: '#cbd5e1',
				panes: {
					enableResize: true,
					separatorColor: '#1f2937',
					separatorHoverColor: 'rgba(100, 116, 139, 0.35)'
				}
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

		priceSeries = priceChart.addSeries(CandlestickSeries, {
			upColor: '#22c55e',
			downColor: '#ef4444',
			wickUpColor: '#22c55e',
			wickDownColor: '#ef4444',
			borderVisible: false
		});

		volumeSeries = priceChart.addSeries(
			HistogramSeries,
			{
			priceFormat: { type: 'volume' },
			priceScaleId: 'right'
			},
			1
		);

		const panes = priceChart.panes();
		if (panes.length > 1) {
			panes[0].setStretchFactor(0.74);
			panes[1].setStretchFactor(0.26);
			priceChart.priceScale('right', 1).applyOptions({
				borderColor: '#334155',
				scaleMargins: {
					top: 0.08,
					bottom: 0.08
				}
			});
		}

		const resizeObserver = new ResizeObserver(() => {
			priceChart?.applyOptions({
				width: priceChartContainer.clientWidth,
				height: getChartHeight()
			});
		});
		resizeObserver.observe(priceChartContainer);
		priceChart.applyOptions({ width: priceChartContainer.clientWidth, height: getChartHeight() });

		const onRangeChange = () => {
			void maybeLoadMoreForVisibleRange();
		};

		priceChart.timeScale().subscribeVisibleTimeRangeChange(onRangeChange);

		void (async () => {
			const loaded = await loadOptions(league);
			if (!loaded || !marketFile) return;
			await loadData();
		})();

		return () => {
			priceChart?.timeScale().unsubscribeVisibleTimeRangeChange(onRangeChange);
			resizeObserver.disconnect();
			priceChart?.remove();
			priceChart = null;
			priceSeries = null;
			volumeSeries = null;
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
			Base Currency
			<select
				bind:value={baseCurrencyKey}
				onchange={() => onBaseCurrencyChange()}
				disabled={loadingOptions || baseCurrencyOptions.length === 0}
			>
				{#each baseCurrencyOptions as option}
					<option value={option.key}>{option.label}</option>
				{/each}
			</select>
		</label>

		<label>
			Quote Currency
			<select
				bind:value={quoteCurrencyKey}
				onchange={() => onQuoteCurrencyChange()}
				disabled={loadingOptions || quoteCurrencyOptions.length === 0}
			>
				{#each quoteCurrencyOptions as option}
					<option value={option.key}>{option.label}</option>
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

	<div class="chart chart-main" bind:this={priceChartContainer}></div>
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
		width: 100%;
		min-height: 100vh;
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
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
		grid-template-columns: repeat(5, minmax(0, 1fr));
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
		flex: 1;
		min-height: 520px;
		border: 1px solid #334155;
		border-radius: 0.5rem;
		overflow: hidden;
	}

	.chart-main {
		height: calc(100vh - 235px);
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

		.chart-main {
			height: calc(100vh - 300px);
			min-height: 420px;
		}
	}
</style>
