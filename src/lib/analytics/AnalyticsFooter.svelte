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

<footer>
	{#if browserEnabled}
		<p>This site uses Matomo to measure overview visits and chart pair views.</p>
	{/if}
	{#if serverEnabled}
		<p>When browser analytics are turned off, this site stores daily totals of overview page loads that reach the server and chart loads by pair.</p>
	{/if}
	<button type="button" onclick={togglePreference} disabled={savingPreference}>
		{optedOut ? 'Turn on browser analytics' : 'Turn off browser analytics'}
	</button>
	{#if preferenceError}
		<p role="status">Could not save your analytics preference.</p>
	{/if}
</footer>

<style>
	footer {
		color: #a7b8d1;
		font-size: 0.82rem;
		margin-top: 0.65rem;
	}

	p {
		margin: 0 0 0.35rem;
	}

	button {
		background: #122039;
		border: 1px solid #425674;
		border-radius: 0.35rem;
		color: #e2e8f0;
		cursor: pointer;
		font: inherit;
		padding: 0.25rem 0.5rem;
	}
</style>
