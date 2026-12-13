<script lang="ts">
	import { dev, version } from '$app/env';
	import { onMount } from 'svelte';

	const UPDATE_INTERVAL = 15 * 60 * 1000;
	let online = $state(true);
	let readyVersion = $state<string>();
	let dismissedVersion = $state<string>();
	let showUpdate = $derived(readyVersion !== undefined && readyVersion !== dismissedVersion);

	onMount(() => {
		if (dev || !('serviceWorker' in navigator)) return;

		const workers = navigator.serviceWorker;
		const listeners = new AbortController();
		const { signal } = listeners;
		let registration: ServiceWorkerRegistration | undefined;
		let checking = false;

		const readyWorker = () => registration?.waiting ?? registration?.active;
		const readReadyVersion = () => readyWorker()?.postMessage('poe-charts:version');

		const watchInstall = () => {
			registration?.installing?.addEventListener('statechange', readReadyVersion, { signal });
		};

		const checkForUpdate = async () => {
			if (!registration || checking || document.hidden || !navigator.onLine) return;
			checking = true;
			try {
				await registration.update();
			} catch {
				// Retry on the next scheduled check or reconnection.
			} finally {
				checking = false;
				if (!signal.aborted) readReadyVersion();
			}
		};

		workers.addEventListener('message', (event) => {
			if (event.source !== readyWorker() || typeof event.data !== 'string') return;
			readyVersion = event.data === version ? undefined : event.data;
		}, { signal });
		workers.addEventListener('controllerchange', readReadyVersion, { signal });
		window.addEventListener('online', checkForUpdate, { signal });
		document.addEventListener('visibilitychange', checkForUpdate, { signal });
		const timer = window.setInterval(checkForUpdate, UPDATE_INTERVAL);

		void workers.ready.then((ready) => {
			if (signal.aborted) return;
			registration = ready;
			registration.addEventListener('updatefound', watchInstall, { signal });
			watchInstall();
			readReadyVersion();
		});

		return () => {
			listeners.abort();
			window.clearInterval(timer);
		};
	});
</script>

<svelte:window bind:online />

<div role="status">
	{#if !online}
		<p class="notice">You’re offline. Market data may be out of date.</p>
	{/if}
</div>

<div class={['update', { notice: showUpdate }]}>
	<div role="status">
		{#if showUpdate}An update is ready. Reload to use the new version.{/if}
	</div>
	{#if showUpdate}
		<div class="actions">
			<button type="button" onclick={() => window.location.reload()}>Reload</button>
			<button type="button" onclick={() => { dismissedVersion = readyVersion; }}>Dismiss</button>
		</div>
	{/if}
</div>

<style lang="scss">
	.notice {
		margin: 0;
		padding: 0.4rem var(--page-gutter);
		border-bottom: var(--panel-border);
		background: var(--surface-raised);
		color: var(--text);
	}
	.update, .actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem 0.75rem;
	}
	.actions button {
		border: var(--panel-border);
	}
</style>
