<script lang="ts">
	import AnalyticsFooter from '#lib/analytics/AnalyticsFooter.svelte';
	import AppVersion from '#lib/AppVersion.svelte';

	let { browserEnabled, serverEnabled }: { browserEnabled: boolean; serverEnabled: boolean } = $props();
</script>

<footer>
	<p>PoE Charts is not affiliated with or endorsed by Grinding Gear Games.</p>
	{#if browserEnabled || serverEnabled}
		<AnalyticsFooter {browserEnabled} {serverEnabled} />
	{/if}
	<AppVersion />
</footer>

<style>
	footer {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.35rem 1rem;
		color: var(--muted);
		font-size: 0.75rem;
		padding: 0.85rem var(--page-gutter);
		width: min(100%, 94rem);
		margin-inline: auto;
	}
	p { margin: 0; }
</style>
