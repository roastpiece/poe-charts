<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<div class="site-heading">
	<img src="/poe_charts_icon.svg" alt="" class="site-logo" />
	<h1>{title}</h1>
</div>

<style>
	.site-heading {
		display: flex;
		align-items: center;
		gap: 0.48rem;
		min-width: 0;
	}

	.site-logo {
		width: 1.85rem;
		height: 1.85rem;
		flex: none;
	}

	h1 {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.02em;
	}
</style>
