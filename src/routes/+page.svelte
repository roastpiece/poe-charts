<script lang="ts">
	import { navigating } from '$app/state';
	import Sparkline from '$lib/chart/Sparkline.svelte';

	let { data } = $props();

	const loading = $derived(navigating.to != null);

	const volumeFormat = new Intl.NumberFormat('en-US');
	const divineFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

	const submitForm = (event: Event) => {
		const form = (event.currentTarget as HTMLSelectElement).form;
		form?.requestSubmit();
	};

	const formatChange = (value: number): string => {
		const rounded = Math.round(value * 10) / 10;
		const digits = Number.isInteger(rounded) ? String(Math.abs(rounded)) : Math.abs(rounded).toFixed(1);
		return `${value < 0 ? '-' : '+'}${digits}%`;
	};
</script>

<main class="page">
	<section class="panel">
		<header class="panel-header">
			<div class="panel-header-top">
				<h1>Market overview</h1>
				<a class="panel-link" href="/chart">Chart</a>
			</div>
			<p>Top 50 pairs over the last 24 hours. The selected category is shown as the base item.</p>
		</header>

		<form class="filters" method="GET">
			<label>
				League
				<select name="league" value={data.league} disabled={loading} onchange={submitForm}>
					{#each data.leagues as league (league)}
						<option value={league} selected={league === data.league}>{league}</option>
					{/each}
				</select>
			</label>

			<label>
				Base category
				<select name="category" value={data.category} disabled={loading} onchange={submitForm}>
					{#each data.categories as category (category)}
						<option value={category} selected={category === data.category}>{category}</option>
					{/each}
				</select>
			</label>

			<label>
				Quote category
				<select name="quoteCategory" value={data.quoteCategory} disabled={loading} onchange={submitForm}>
					<option value="" selected={data.quoteCategory === ''}>Any</option>
					{#each data.categories as category (category)}
						<option value={category} selected={category === data.quoteCategory}>{category}</option>
					{/each}
				</select>
			</label>

			<label>
				Sort
				<select name="sort" value={data.sort} disabled={loading} onchange={submitForm}>
					<option value="base" selected={data.sort === 'base'}>Base volume</option>
					<option value="quote" selected={data.sort === 'quote'}>Quote volume</option>
				</select>
			</label>
		</form>

		<div class="results" aria-busy={loading}>
			{#if loading}
				<p class="loading" role="status">
					<span class="spinner" aria-hidden="true"></span>
					Loading
				</p>
			{/if}
		{#if data.pairs.length === 0}
			<p class="empty">No pairs in this category.</p>
		{:else}
			<table>
				<thead>
					<tr>
						<th class="rank">#</th>
						<th>Pair</th>
						<th>24h</th>
						<th class="volume">Base volume (24h)</th>
						<th class="volume">Quote volume (24h)</th>
						<th class="volume">Divine volume (24h)</th>
					</tr>
				</thead>
				<tbody>
					{#each data.pairs as pair (pair.href)}
						<tr>
							<td class="rank">{pair.rank}</td>
							<td><a href={pair.href}>{pair.label}</a></td>
							<td class="change">
								{#if pair.changePercent == null}
									<span class="pct">—</span>
								{:else}
									{#key `${pair.href}:${pair.points[0]?.time}:${pair.points.at(-1)?.time}:${pair.changePercent}`}
										<Sparkline points={pair.points} up={pair.changePercent >= 0} />
									{/key}
									<span
										class="pct"
										class:up={pair.changePercent >= 0}
										class:down={pair.changePercent < 0}
									>
										{formatChange(pair.changePercent)}
									</span>
								{/if}
							</td>
							<td class="volume">{volumeFormat.format(pair.baseVolume)}</td>
							<td class="volume">{volumeFormat.format(pair.quoteVolume)}</td>
							<td class="volume">
								{pair.divineVolume == null ? '—' : divineFormat.format(pair.divineVolume)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
		</div>
	</section>
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: 'IBM Plex Sans', 'Segoe UI', sans-serif;
		background: radial-gradient(circle at 12% 8%, #10203f 0%, #050b18 48%, #02050d 100%);
		color: #e2e8f0;
	}

	.page {
		min-height: 100vh;
		padding: 0.6rem;
		box-sizing: border-box;
	}

	.panel {
		max-width: 72rem;
		margin: 0 auto;
		padding: 0.75rem;
		border-radius: 0.72rem;
		border: 1px solid #21304e;
		background: linear-gradient(165deg, rgba(10, 20, 38, 0.96), rgba(7, 15, 30, 0.95));
	}

	.panel-header-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}

	.panel-header h1 {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.02em;
	}

	.panel-header p {
		margin: 0.2rem 0 0;
		font-size: 0.74rem;
		line-height: 1.35;
		color: #89a7d2;
	}

	.panel-link {
		color: #7dd3fc;
		font-size: 0.78rem;
		font-weight: 600;
		text-decoration: none;
	}

	.panel-link:hover {
		text-decoration: underline;
	}

	.filters {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) repeat(3, minmax(0, 1fr));
		gap: 0.55rem;
		margin: 0.75rem 0;
	}

	@media (max-width: 720px) {
		.filters {
			grid-template-columns: 1fr 1fr;
		}
	}

	label {
		display: grid;
		gap: 0.28rem;
		font-size: 0.74rem;
		color: #89a7d2;
	}

	select {
		display: block;
		width: 100%;
		box-sizing: border-box;
		background: #0f172a;
		color: #e2e8f0;
		border: 1px solid #334155;
		border-radius: 0.42rem;
		padding: 0.44rem 0.52rem;
		font-size: 0.82rem;
	}

	select:disabled {
		opacity: 0.7;
	}

	.results {
		position: relative;
	}

	.results[aria-busy='true'] table,
	.results[aria-busy='true'] .empty {
		opacity: 0.35;
	}

	.loading {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		gap: 0.5rem;
		margin: 0;
		padding-top: 0.85rem;
		color: #e2e8f0;
		font-size: 0.84rem;
		font-weight: 600;
	}

	.spinner {
		width: 1rem;
		height: 1rem;
		border: 2px solid #334155;
		border-top-color: #7dd3fc;
		border-radius: 50%;
		animation: spin 0.7s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.empty {
		margin: 0.4rem 0 0.2rem;
		color: #89a7d2;
		font-size: 0.84rem;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.84rem;
	}

	th {
		text-align: left;
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		color: #89a7d2;
		padding: 0.35rem 0.4rem;
		border-bottom: 1px solid #21304e;
	}

	td {
		padding: 0.38rem 0.4rem;
		border-bottom: 1px solid rgba(33, 48, 78, 0.7);
	}

	tr:hover td {
		background: rgba(15, 23, 42, 0.55);
	}

	.rank,
	.volume {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.rank {
		width: 2.4rem;
		color: #94a3b8;
	}

	.change {
		width: 1%;
		white-space: nowrap;
	}

	.pct {
		display: inline-block;
		min-width: 3.4rem;
		margin-left: 0.45rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		color: #94a3b8;
		vertical-align: middle;
	}

	.pct.up {
		color: #22c55e;
	}

	.pct.down {
		color: #ef4444;
	}

	a {
		color: #e2e8f0;
		text-decoration: none;
	}

	td a:hover {
		color: #7dd3fc;
	}
</style>
