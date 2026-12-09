<script lang="ts">
	let { label, compact = false, dialog = false, id, expanded, controls, disabled, onclick }: {
		label: string; compact?: boolean; dialog?: boolean; id?: string; expanded?: boolean;
		controls?: string; disabled?: boolean; onclick: () => void;
	} = $props();
</script>

<button type="button" {id} class={{ compact }} aria-haspopup={dialog ? 'dialog' : undefined}
	aria-expanded={expanded} aria-controls={controls} {disabled} {onclick}>{label}</button>

<style lang="scss">
	.compact { min-height: 1.85rem; padding: 0.2rem 0.45rem; font-size: 0.79rem; }
	button[aria-expanded="true"] { background: var(--accent-surface); color: var(--text); }
</style>
