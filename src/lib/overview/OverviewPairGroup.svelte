<script lang="ts">
	import { getOverviewSubrows } from '#lib/overview.remote.ts';
	import type { OverviewPageData, OverviewPairDetails, OverviewPairRow } from '#lib/overviewPage.ts';
	import PairRow from './OverviewPairRow.svelte';

	let { pair, data, showTrends, striped }: {
		pair: OverviewPairRow;
		data: Pick<OverviewPageData, 'realm' | 'league' | 'category' | 'item' | 'sort' | 'latestTs' | 'divineIcon'>;
		showTrends: boolean;
		striped: boolean;
	} = $props();

	const controls = $props.id();
	let expanded = $state(false);
	let rows = $state.raw<OverviewPairDetails[]>();
	let loading = $state(false);
	let failed = $state(false);

	const load = async () => {
		const { realm, league, category, item, sort, latestTs } = data;
		if (latestTs == null || rows || loading) return;

		loading = true;
		failed = false;
		const request = getOverviewSubrows({
			realm, league, category, item, sort, endTs: latestTs,
			baseItem: pair.baseItem, leaderFileKey: pair.fileKey
		});
		try {
			if (request.error) await request.refresh();
			rows = await request;
		} catch {
			failed = true;
		} finally {
			loading = false;
		}
	};

	const toggle = () => {
		expanded = !expanded;
		if (expanded) void load();
	};
</script>

<!-- svelte-ignore a11y_no_redundant_roles (mobile CSS changes the native table display) -->
<tbody role="rowgroup">
	<PairRow {pair} {showTrends} {striped} divineIcon={data.divineIcon}
		disclosure={pair.hasAlternates ? { expanded, controls, ontoggle: toggle } : undefined} />
</tbody>
{#if pair.hasAlternates}
	<!-- svelte-ignore a11y_no_redundant_roles (mobile CSS changes the native table display) -->
	<tbody id={controls} role="rowgroup" hidden={!expanded}>
		{#if expanded}
			{#if rows?.length}
				{#each rows as row (row.fileKey)}
					<PairRow pair={row} {showTrends} {striped} divineIcon={data.divineIcon} alternate />
				{/each}
			{:else}
				<tr>
					<td colspan="6">
						{#if loading}
							<span role="status">Loading pairs…</span>
						{:else if failed}
							<span role="alert">Could not load pairs.</span>
							<button type="button" onclick={() => void load()}>Retry</button>
						{:else if rows}
							<span role="status">No other pairs traded in this period.</span>
						{/if}
					</td>
				</tr>
			{/if}
		{/if}
	</tbody>
{/if}

<style lang="scss">
	tbody[hidden] { display: none; }
	td {
		padding: 0.55rem 1rem 0.55rem 2.5rem;
		border-bottom: 1px solid var(--border);
		color: var(--muted);
		background: var(--surface);
		font-size: 0.85rem;
	}
	td button { margin-inline-start: 0.5rem; }

	@media (max-width: 799px) {
		tbody { display: block; }
		td { display: block; }
		tr { display: block; }
	}
</style>
