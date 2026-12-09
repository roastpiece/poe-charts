<script lang="ts">
	import { onMount } from 'svelte';
	let { value, left, top, width, onfinish }: {
		value: string; left: number; top: number; width: number; onfinish: (text?: string) => void;
	} = $props();
	let input: HTMLTextAreaElement;
	let draft = $state('');
	let finished = false;

	onMount(() => {
		draft = value;
		input.focus();
		input.select();
	});

	function finish(text?: string) {
		if (finished) return;
		finished = true;
		onfinish(text);
	}

	function onkeydown(event: KeyboardEvent) {
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			finish();
		} else if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			finish(draft);
		}
	}

</script>

<textarea class="draw-editor" aria-label="Drawing text" bind:this={input} bind:value={draft} spellcheck="false"
	{onkeydown} onblur={() => finish(draft)} style:left={left + 'px'} style:top={top + 'px'} style:width={width + 'px'}></textarea>

<style lang="scss">
	.draw-editor {
		position: absolute;
		z-index: 15;
		min-width: 140px;
		min-height: 30px;
		padding: 4px 6px;
		background: var(--surface-raised);
		color: var(--text);
		border: 1px solid var(--accent);
		border-radius: 4px;
		outline: none;
		font: 14px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif;
		resize: both;
		pointer-events: auto;
		box-sizing: border-box;
	}
</style>
