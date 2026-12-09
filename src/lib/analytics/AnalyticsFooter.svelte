<script lang="ts">
	import { onMount } from 'svelte';
	import { browserAnalyticsOptedOut } from './preferences';
	import { setAnalyticsOptOut } from './preferences.remote';

	let { browserEnabled, serverEnabled }: { browserEnabled: boolean; serverEnabled: boolean } = $props();
	let optedOut = $state(false);
	let savingPreference = $state(false);
	let preferenceError = $state(false);
	let channel: BroadcastChannel | undefined;

	const syncPreference = () => {
		optedOut = browserAnalyticsOptedOut();
	};

	onMount(() => {
		syncPreference();
		if (typeof BroadcastChannel !== 'undefined') {
			channel = new BroadcastChannel('poe-analytics-preference');
			channel.onmessage = syncPreference;
		}
		return () => channel?.close();
	});

	const togglePreference = async () => {
		savingPreference = true;
		preferenceError = false;
		try {
			const next = !browserAnalyticsOptedOut();
			await setAnalyticsOptOut(next);
			syncPreference();
			if (optedOut === next) channel?.postMessage(null);
			else preferenceError = true;
		} catch {
			preferenceError = true;
		} finally {
			savingPreference = false;
		}
	};
</script>

<svelte:window onfocus={syncPreference} onpageshow={syncPreference} />

<div class="analytics">
	<p>
		{#if browserEnabled}
			This site uses Matomo to measure overview visits and chart pair views.
		{:else}
			Browser analytics are off. When enabled, this site uses Matomo to measure overview visits and chart pair views.
		{/if}
	</p>
	{#if serverEnabled}
		<p>When browser analytics are turned off, this site stores daily totals of overview page loads that reach the server and chart loads by pair.</p>
	{/if}
	{#if browserEnabled || serverEnabled}
		<button type="button" onclick={togglePreference} disabled={savingPreference}>
			{optedOut ? 'Turn on browser analytics' : 'Turn off browser analytics'}
		</button>
	{/if}
	{#if preferenceError}
		<p role="status">Could not save your analytics preference.</p>
	{/if}
</div>

<style lang="scss">
	.analytics {
		display: grid;
		justify-items: start;
		gap: 0.55rem;
	}

	p { margin: 0; }
</style>
