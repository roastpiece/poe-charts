<script lang="ts">
	import { onMount } from 'svelte';
	import { browserAnalyticsOptedOut, setBrowserAnalyticsOptOut } from './preferences';

	let { browserEnabled, serverEnabled }: { browserEnabled: boolean; serverEnabled: boolean } = $props();
	let optedOut = $state(false);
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

	const togglePreference = () => {
		setBrowserAnalyticsOptOut(!browserAnalyticsOptedOut());
		syncPreference();
		channel?.postMessage(null);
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
	<button type="button" onclick={togglePreference}>
		{optedOut ? 'Turn on browser analytics' : 'Turn off browser analytics'}
	</button>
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
