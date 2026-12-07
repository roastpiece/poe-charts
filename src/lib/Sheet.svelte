<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open,
		title,
		onclose,
		children
	}: {
		open: boolean;
		title: string;
		onclose: () => void;
		children: Snippet;
	} = $props();

	const titleId = $props.id();
	let dialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	class="sheet"
	bind:this={dialog}
	aria-labelledby={titleId}
	oncancel={(event) => {
		event.preventDefault();
		onclose();
	}}
>
	<header>
		<h2 id={titleId}>{title}</h2>
		<button type="button" onclick={onclose}>Close</button>
	</header>
	<div class="content">
		{@render children()}
	</div>
</dialog>

<style>
	.sheet {
		width: min(38rem, calc(100% - 2rem));
		max-width: none;
		max-height: min(46rem, calc(100dvh - 2rem));
		padding: 0;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 18px 55px #0009;
	}

	.sheet[open] {
		display: flex;
		flex-direction: column;
	}

	.sheet::backdrop { background: #090806ad; }

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		border-bottom: 1px solid var(--border);
		padding: 0.75rem 1rem;
	}

	h2 { margin: 0; font-size: 1.05rem; }
	.content { overflow: auto; min-height: 0; padding: 1rem; }

	@media (max-width: 899px) {
		.sheet {
			width: 100%;
			margin: auto 0 0;
			max-height: min(80dvh, 44rem);
		}
	}
</style>
