<script lang="ts">
	import type { Snippet } from 'svelte';

	let { active, marketsHref, chartHref, children }: {
		active: 'markets' | 'chart';
		marketsHref: string;
		chartHref: string;
		children: Snippet;
	} = $props();
</script>

<header class="site-header">
	<div class="header-inner">
		<a class="wordmark" href={marketsHref}>
			<img src="/poe_charts_icon.svg" alt="" width="30" height="30" />
			<span>PoE Charts</span>
		</a>
		<nav aria-label="Primary">
			<a href={marketsHref} aria-current={active === 'markets' ? 'page' : undefined}>Markets</a>
			<a href={chartHref} aria-current={active === 'chart' ? 'page' : undefined}>Chart</a>
		</nav>
		<div class="context">
			{@render children()}
		</div>
	</div>
</header>

<style>
	.site-header { border-bottom: 1px solid var(--border); background: var(--surface); }
	.header-inner {
		width: min(100%, 94rem);
		margin: 0 auto;
		padding: 0.65rem var(--page-gutter);
		display: grid;
		grid-template-columns: auto auto 1fr;
		align-items: center;
		gap: clamp(0.65rem, 2vw, 1.65rem);
	}
	.wordmark {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		white-space: nowrap;
		color: var(--text);
		text-decoration: none;
		font-family: var(--heading-font);
		font-weight: 700;
		font-size: 1.18rem;
	}
	.wordmark img { flex: none; object-fit: contain; }
	nav, .context { display: flex; align-items: center; gap: 0.35rem; }
	nav a {
		padding: 0.45rem 0.65rem;
		border-radius: 0.35rem;
		font-size: 0.875rem;
		color: var(--muted);
		text-decoration: none;
	}
	nav a[aria-current] {
		background: var(--accent-surface);
		color: var(--text);
		font-weight: 650;
	}
	.context { margin-left: auto; min-width: 0; }

	@media (max-width: 599px) {
		.header-inner { grid-template-columns: auto 1fr; gap: 0.55rem 0.85rem; }
		.context { grid-column: 1 / -1; width: 100%; margin: 0; }
	}
</style>
