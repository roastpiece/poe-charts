<script lang="ts">
	import AnalyticsFooter from '#lib/analytics/AnalyticsFooter.svelte';
	import AppVersion from '#lib/AppVersion.svelte';

	let { browserEnabled, serverEnabled }: { browserEnabled: boolean; serverEnabled: boolean } = $props();
</script>

<div class="about">
	<p>PoE Charts is not affiliated with or endorsed by Grinding Gear Games.</p>
	<AnalyticsFooter {browserEnabled} {serverEnabled} />
	<AppVersion />
</div>

<style>
	.about {
		display: grid;
		gap: 0.85rem;
		color: var(--muted);
		font-size: 0.85rem;
	}
	p { margin: 0; }
	.about :global(.version) { margin: 0; }
</style>
