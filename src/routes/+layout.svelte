<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

<style lang="scss">
	:global(html) {
		color-scheme: dark;
		--page: #0b0b0b;
		--surface: #171614;
		--chart-background: #0d0d0e;
		--chart-grid: #292725;
		--surface-raised: #252320;
		--surface-hover: #302d29;
		--input: #12110f;
		--border: #625b50;
		--control-border: #777064;
		--text: #faf6ee;
		--muted: #d4cbbe;
		--accent: #cfb38b;
		--accent-surface: #2b2823;
		--positive: #65e4a3;
		--negative: #ff817d;
		--page-gutter: clamp(0.75rem, 2.2vw, 2rem);
		--panel-border: 1px solid var(--border);
		--input-border: var(--input-border);
		--control-radius: 0.35rem;
		--panel-radius: 0.45rem;
		--dialog-shadow: 0 18px 55px #0009;
		--dialog-backdrop: #090806ad;
		--focus-outline: var(--focus-outline);
		--chart-separator-hover: rgba(167, 143, 101, 0.35);
		--chart-range-line: #bd9f7a;
		--chart-midpoint-line: #ffdbab;
		--heading-font: 'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif;
	}
	:global(*, *::before, *::after) { box-sizing: border-box; }
	:global(html:has(.chart-page)),
	:global(body:has(.chart-page)) {
		height: 100%;
		overflow: hidden;
	}
	:global(body:has(.chart-page)) {
		display: flex;
		flex-direction: column;
	}
	:global(body) {
		margin: 0;
		background: var(--page);
		color: var(--text);
		font: 0.9375rem 'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif;
	}
	:global(button, input, select, textarea) { font: inherit; }
	:global(button, select, input:not([type="checkbox"]):not([type="radio"]), textarea) {
		color: var(--text);
		background: var(--input);
		border: var(--input-border);
		border-radius: var(--control-radius);
	}
	:global(button, select) { min-height: 2.15rem; padding: 0.35rem 0.6rem; }
	:global(button, summary) { cursor: pointer; }
	:global(button:hover:not(:disabled), select:hover:not(:disabled)) { background: var(--surface-hover); }
	:global(:disabled) { opacity: 0.65; cursor: not-allowed; }
	:global(:focus-visible) { outline: var(--focus-outline); outline-offset: 2px; }
	:global(a) { color: var(--accent); }
	:global(.sr-only) {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		border: 0;
	}
</style>
