<script lang="ts">
	let { id, title, onclose }: { id: string; title: string; onclose: () => void } = $props();
</script>

<header>
	<h2 {id}>{title}</h2>
	<button type="button" onclick={onclose}>Close</button>
</header>

<style lang="scss">
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		border-bottom: var(--panel-border);
		padding: 0.75rem 1rem;
	}

	h2 { margin: 0; font-size: 1.05rem; }
</style>
