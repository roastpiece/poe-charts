<script lang="ts">
	import { afterNavigate, beforeNavigate, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { REALM_LABELS, REALMS } from '#lib/common/realm.ts';
	import AnalyticsFooter from '#lib/analytics/AnalyticsFooter.svelte';
	import { trackPageView } from '#lib/analytics/siteViews.ts';
	import AppVersion from '#lib/AppVersion.svelte';
	import DataAsOf from '#lib/DataAsOf.svelte';
	import { startHourlyRefresh } from '#lib/hourlyRefresh.ts';
	import Hint from '#lib/Hint.svelte';
	import SiteHeading from '#lib/SiteHeading.svelte';
	import Sparkline from '#lib/chart/Sparkline.svelte';
	import SearchCombobox, { type ComboboxOption } from '#lib/chart/SearchCombobox.svelte';
	import { overviewCacheKey, withOverviewRefreshResult, writeOverviewCache } from '#lib/overviewClientCache.ts';
	import { readOverviewInput, type OverviewPoint } from '#lib/overviewPage.ts';
	import { getOverview } from '#lib/overview.remote.ts';
	import { readOverviewScroll, saveOverviewScroll } from '#lib/overviewScroll.ts';
	import { onMount, tick } from 'svelte';

	let { data } = $props();

	let scrollBody: HTMLElement;
	let filtersForm = $state<HTMLFormElement | undefined>();
	let itemInput = $state('');
	let selectedItem = $state('');

	$effect(() => {
		selectedItem = data.item;
		itemInput = data.items.find((item) => item.id === data.item)?.label ?? '';
	});

	const selectedItemLabel = $derived(data.items.find((item) => item.id === data.item)?.label ?? '');
	const itemChoices = $derived<ComboboxOption[]>(
		(() => {
			const query = itemInput.trim().toLowerCase();
			const matches = query
				? data.items.filter((item) => item.label.toLowerCase().includes(query))
				: data.items;
			return matches.slice(0, 120).map((item) => ({ id: item.id, primary: item.label }));
		})()
	);
	const pageCount = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)));
	const rangeStart = $derived(data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1);
	const rangeEnd = $derived(Math.min(data.page * data.pageSize, data.total));

	const refreshOverview = async () => {
		const input = readOverviewInput(page.url);
		const key = overviewCacheKey(input);
		const overview = getOverview(input);
		await overview.refresh();
		const refreshed = await overview;
		writeOverviewCache(key, refreshed);
		if (overviewCacheKey(readOverviewInput(page.url)) === key) {
			await withOverviewRefreshResult(key, refreshed, () => invalidate('market:overview'));
		}
	};

	onMount(() => startHourlyRefresh(() => {
		void refreshOverview().catch(() => {});
	}));

	const loading = $derived(navigating.to != null);
	const overviewHref = () => `${location.pathname}${location.search}`;

	const volumeFormat = new Intl.NumberFormat('en-US');
	const divineFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

	const submitForm = (event: Event) => {
		const form = (event.currentTarget as HTMLSelectElement).form;
		form?.requestSubmit();
	};

	const onItemChange = async (id: string | null) => {
		selectedItem = id ?? '';
		if (id) itemInput = data.items.find((item) => item.id === id)?.label ?? itemInput;
		await tick();
		filtersForm?.requestSubmit();
	};

	const hrefWithPage = (pageNumber: number): string => {
		const params = new URLSearchParams(page.url.search);
		if (pageNumber <= 1) params.delete('page');
		else params.set('page', String(pageNumber));
		const query = params.toString();
		return query ? `/?${query}` : '/';
	};

	const formatChange = (value: number): string => {
		const rounded = Math.round(value * 10) / 10;
		return `${rounded < 0 ? '-' : '+'}${Math.abs(rounded).toFixed(1)}%`;
	};

	const firstPricedPoint = (points: OverviewPoint[]) => points.find((point) => point.value != null);

	const lastPricedPoint = (points: OverviewPoint[]) => {
		for (let index = points.length - 1; index >= 0; index -= 1) {
			if (points[index].value != null) return points[index];
		}
		return undefined;
	};

	const formatQuotePrice = (value: number): string => {
		const abs = Math.abs(value);
		if (abs >= 1000) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
		if (abs >= 1) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
		return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format(value);
	};

	beforeNavigate((navigation) => {
		if (navigation.shallow && navigation.type === 'goto') return;
		if (navigation.to?.url.pathname !== '/chart') return;
		saveOverviewScroll(overviewHref(), scrollBody.scrollTop);
	});

	afterNavigate((navigation) => {
		if (navigation.shallow && navigation.type === 'goto') return;

		if (!navigation.from || navigation.from.url.pathname === '/chart') {
			trackPageView(data.browserAnalyticsEnabled, { path: '/', realm: data.realm, league: data.league });
		}
		if (navigation.from?.url.pathname !== '/chart') {
			scrollBody.scrollTop = 0;
			return;
		};
		const top = readOverviewScroll(overviewHref());
		if (top == null) return;
		scrollBody.scrollTop = top;
	});
</script>

<svelte:head>
	<title>{data.league ? `${data.league} Market Overview` : 'Market Overview'} | PoE Charts</title>
</svelte:head>

<main class="page" bind:this={scrollBody}>
	<section class="panel">
		<header class="panel-header">
			<div class="panel-header-top">
				<SiteHeading title="Market overview" />
				<a class="panel-link" href={`/chart?realm=${data.realm}${data.league ? `&league=${encodeURIComponent(data.league)}` : ''}`}>Chart</a>
			</div>
			<div class="panel-header-split">
				<p>
					{#if data.item}
						Every pair that includes {selectedItemLabel} over the last 24 hours.
					{:else}
						Top pairs over the last 24 hours, {data.pageSize} per page.
					{/if}
					Quoted in chaos, then divine, otherwise in the more valuable item.
				</p>
				<DataAsOf ts={data.latestTs} align="end" />
			</div>
		</header>

		<form class="filters" method="GET" bind:this={filtersForm}>
			{#if selectedItem}
				<input type="hidden" name="item" value={selectedItem} />
				<input type="hidden" name="category" value={data.category} />
			{/if}
			<label>
				Realm
				<select name="realm" value={data.realm} disabled={loading} onchange={submitForm}>
					{#each REALMS as realm (realm)}
						<option value={realm} selected={realm === data.realm}>{REALM_LABELS[realm]}</option>
					{/each}
				</select>
			</label>

			<label>
				League
				<select name="league" value={data.league} disabled={loading} onchange={submitForm}>
					{#each data.leagues as league (league)}
						<option value={league} selected={league === data.league}>{league}</option>
					{/each}
				</select>
			</label>

			<div class="item-filter">
				<label for="overview-search">Search</label>
				<SearchCombobox
					id="overview-search"
					clearable
					onclear={() => void onItemChange(null)}
					bind:value={itemInput}
					disabled={loading || data.items.length === 0}
					options={itemChoices}
					onchange={(id) => void onItemChange(id)}
				/>
			</div>

			<label>
				Base category
				<select name="category" value={data.category} disabled={loading || selectedItem !== ''} onchange={submitForm}>
					<option value="" selected={data.category === ''}>Any</option>
					{#each data.categories as category (category)}
						<option value={category} selected={category === data.category}>{category}</option>
					{/each}
				</select>
			</label>

			<label>
				Sort
				<select name="sort" value={data.sort} disabled={loading} onchange={submitForm}>
					<option value="base" selected={data.sort === 'base'}>Base volume</option>
					<option value="quote" selected={data.sort === 'quote'}>Quote volume</option>
					<option value="divine" selected={data.sort === 'divine'}>Divine volume</option>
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
			<p class="empty">{data.item ? 'No pairs for this item.' : data.category ? 'No pairs in this category.' : 'No pairs.'}</p>
			{:else}
				<table>
					<thead>
						<tr>
							<th class="rank">#</th>
							<th class="pair">Pair</th>
							<th class="change">24h</th>
							<th class="volume">Base volume (24h)</th>
							<th class="volume">Quote volume (24h)</th>
							<th class="volume volume-divine">
								<span class="volume-label">
									Divine volume (24h)
									<Hint
										label="How divine volume is calculated"
										text="Calculated from the base volume and the exchange rate."
									/>
								</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{#each data.pairs as pair (pair.href)}
							<tr>
								<td class="rank">{pair.rank}</td>
								<td class="pair">
									<a href={pair.href}>
										{#if pair.baseIcon}
											<img class="item-icon" src={pair.baseIcon} alt="" title={pair.baseLabel} width={26} height={26} />
										{/if}
										<span class="pair-name">{pair.label}</span>
									</a>
								</td>
								<td class="change">
									<span class="change-row">
										{#if pair.changePercent != null}
											<span class="spark-slot">
												{#key `${pair.href}:${firstPricedPoint(pair.points)?.time}:${lastPricedPoint(pair.points)?.time}:${pair.points.filter((point) => point.value == null).length}:${pair.changePercent}`}
													<Sparkline points={pair.points} up={pair.changePercent >= 0} />
												{/key}
											</span>
										<span class="quote-price">{formatQuotePrice(lastPricedPoint(pair.points)?.value ?? 0)}</span>
											<span class="quote-icon-slot">
												{#if pair.quoteIcon}
												<img class="item-icon" src={pair.quoteIcon} alt="" title={pair.quoteLabel} width={26} height={26} />
												{/if}
											</span>
										{/if}
										<span
											class="pct"
											class:up={pair.changePercent != null && pair.changePercent >= 0}
											class:down={pair.changePercent != null && pair.changePercent < 0}
										>
											{pair.changePercent == null ? '—' : `(${formatChange(pair.changePercent)})`}
										</span>
									</span>
								</td>
								<td class="volume">
									<span class="volume-value">
										<span>{volumeFormat.format(pair.baseVolume)}</span>
										<span class="volume-icon-slot">
											{#if pair.baseIcon}
											<img class="item-icon" src={pair.baseIcon} alt="" title={pair.baseLabel} width={26} height={26} />
											{/if}
										</span>
									</span>
								</td>
								<td class="volume">
									<span class="volume-value">
										<span>{volumeFormat.format(pair.quoteVolume)}</span>
										<span class="volume-icon-slot">
											{#if pair.quoteIcon}
											<img class="item-icon" src={pair.quoteIcon} alt="" title={pair.quoteLabel} width={26} height={26} />
											{/if}
										</span>
									</span>
								</td>
								<td class="volume volume-divine">
									<span class="volume-value">
									<span>{pair.divineVolume == null ? '—' : divineFormat.format(pair.divineVolume)}</span>
										<span class="volume-icon-slot">
											{#if data.divineIcon}
											<img class="item-icon" src={data.divineIcon} alt="" title="Divine Orb" width={26} height={26} />
											{/if}
										</span>
									</span>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
			{#if data.total > 0}
				<nav class="pager" aria-label="Pages">
					<p>{rangeStart}–{rangeEnd} of {data.total}</p>
					{#if pageCount > 1}
						{#if data.page > 1}
							<a href={hrefWithPage(1)}>First</a>
							<a href={hrefWithPage(data.page - 1)}>Previous</a>
						{:else}
							<span class="pager-disabled">First</span>
							<span class="pager-disabled">Previous</span>
						{/if}
						<span>Page {data.page} of {pageCount}</span>
						{#if data.page < pageCount}
							<a href={hrefWithPage(data.page + 1)}>Next</a>
							<a href={hrefWithPage(pageCount)}>Last</a>
						{:else}
							<span class="pager-disabled">Last</span>
							<span class="pager-disabled">Next</span>
						{/if}
					{/if}
				</nav>
			{/if}
			{#if data.browserAnalyticsEnabled || data.serverAnalyticsEnabled}
			<AnalyticsFooter browserEnabled={data.browserAnalyticsEnabled} serverEnabled={data.serverAnalyticsEnabled} />
			{/if}
			<AppVersion />
		</div>
	</section>
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: 'IBM Plex Sans', 'Segoe UI', sans-serif;
		background: radial-gradient(circle at 12% 8%, #10203f 0%, #050b18 48%, #02050d 100%);
		color: #e2e8f0;
		overflow: hidden;
	}

	.page {
		height: 100vh;
		padding: 0.6rem;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		overflow: auto;
		scrollbar-width: thin;
	}

	.panel {
		flex: 1 1 auto;
		min-height: fit-content;
		width: 100%;
		max-width: 90rem;
		margin: 0 auto;
		padding: 0.75rem;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		border-radius: 0.72rem;
		border: 1px solid #21304e;
		background: #0a1426;
	}

	.panel-header,
	.filters {
		flex: none;
	}

	.panel-header-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}

	.panel-header p {
		margin: 0.2rem 0 0;
		font-size: 0.74rem;
		line-height: 1.35;
		color: #89a7d2;
	}

	.panel-header-split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 0.75rem;
		align-items: start;
		margin-top: 0.2rem;
	}

	.panel-header-split > p {
		margin: 0;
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
		display: flex;
		flex-wrap: wrap;
		gap: 0.55rem;
		margin: 0.75rem 0;
	}

	.item-filter {
		display: grid;
		gap: 0.28rem;
		flex: 1 1 16rem;
		min-width: 12rem;
	}

	.pager {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.9rem;
		margin-top: 0.55rem;
		color: #89a7d2;
		font-size: 0.78rem;
	}

	.pager p {
		margin: 0 auto 0 0;
	}

	.pager a {
		color: #7dd3fc;
		font-weight: 600;
	}

	.pager a:hover {
		text-decoration: underline;
	}

	.pager-disabled {
		color: #475569;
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
		flex: 1 1 auto;
		min-height: fit-content;
		display: flex;
		flex-direction: column;
	}

	.results[aria-busy="true"] table,
	.results[aria-busy="true"] .empty {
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
		flex: 1 1 auto;
		width: 100%;
		height: 100%;
		min-height: 0;
		display: flex;
		flex-direction: column;
		font-size: 0.84rem;
	}

	thead,
	tbody {
		scrollbar-width: thin;
	}

	thead {
		flex: none;
		display: block;
		position: sticky;
		background: #0a1426;
		top: -0.6rem;
		z-index: 10;
	}

	tbody {
		flex: 1 1 auto;
		min-height: 0;
		display: block;
		/*overflow-y: auto;*/
		scrollbar-color: #334155 transparent;
	}

	thead tr,
	tbody tr {
		display: table;
		width: 100%;
		table-layout: fixed;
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
		box-sizing: border-box;
	}

	td {
		padding: 0.38rem 0.4rem;
		border-bottom: 1px solid rgba(33, 48, 78, 0.7);
		box-sizing: border-box;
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
		width: 3rem;
		color: #94a3b8;
	}

	.pair {
		overflow: hidden;
	}

	.pair a {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}

	.pair-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.change {
		width: 18rem;
	}

	.change-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}

	.spark-slot {
		flex: none;
	}

	.quote-price {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: #e2e8f0;
	}

	.quote-icon-slot {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.65rem;
	}

	.quote-icon-slot .item-icon {
		max-width: 100%;
		max-height: 100%;
	}

	.item-icon {
		flex: none;
		height: 1.65rem;
		width: auto;
		max-width: 2.4rem;
		object-fit: contain;
	}

	.volume {
		width: 9rem;
		white-space: nowrap;
	}

	.volume-divine {
		width: 10.5rem;
	}

	.volume-label {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.25rem;
	}

	.volume-value {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.35rem;
		width: 100%;
	}

	.volume-icon-slot {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.65rem;
	}

	.volume-icon-slot .item-icon {
		max-width: 100%;
		max-height: 100%;
	}

	.pct {
		flex: none;
		width: 3.35rem;
		margin-left: 0;
		text-align: right;
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		color: #94a3b8;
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
