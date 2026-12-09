<script lang="ts">
	let { bookmarked, onclick }: { bookmarked: boolean; onclick: () => void } = $props();
</script>

<button type="button" aria-label={bookmarked ? 'Remove pair bookmark' : 'Bookmark pair'}
	aria-pressed={bookmarked} {onclick}>{bookmarked ? '★' : '☆'}</button>

<style lang="scss">
	button { border: 0; color: var(--accent); background: transparent; flex: none; min-height: 1.6rem; padding: 0.1rem 0.4rem; font-size: 1.05rem; line-height: 1; }
</style>
