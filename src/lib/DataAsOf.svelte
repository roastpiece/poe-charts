<script lang="ts">
	import { onMount } from 'svelte';
	import Hint from '#lib/Hint.svelte';
	import { isLeagueStale } from '#lib/chart/ranges.ts';

	let { ts = null }: { ts?: number | null } = $props();
	let now = $state(Date.now());

	const date = $derived(ts == null ? null : new Date(ts * 1000));
	const absolute = $derived(date ? date.toISOString() : '');
	const age = $derived(ts == null ? null : Math.max(0, Math.floor(now / 1000 - ts)));
	const relative = $derived(age == null ? '' : new Intl.RelativeTimeFormat('en', { numeric: 'always' }).format(
		age >= 86400 ? -Math.floor(age / 86400) : age >= 3600 ? -Math.floor(age / 3600) : -Math.floor(age / 60),
		age >= 86400 ? 'day' : age >= 3600 ? 'hour' : 'minute'
	));
	const stale = $derived(ts != null && isLeagueStale(ts, Math.floor(now / 1000)));

	onMount(() => {
		const id = setInterval(() => { now = Date.now(); }, 30_000);
		return () => clearInterval(id);
	});
</script>

<div class="data-as-of">
	{#if date}
		<span>Data as of <time datetime={absolute} title={absolute}>{relative}</time></span>
		{#if stale}<span class="stale">Stale data</span>{/if}
	{:else}
		<span>No data timestamp</span>
	{/if}
	<Hint label="Feed delay" text="Grinding Gear Games’ API serves data that is at least one hour old." />
</div>

<style lang="scss">
	.data-as-of {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.3rem 0.48rem;
		font-size: 0.78rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	time { color: var(--text); }
	.stale { color: var(--accent); }
</style>
