<script lang="ts">
	export type ComboboxOption = {
		id: string;
		primary: string;
		secondary?: string;
		tone?: 'muted' | 'stale';
	};
	

	let {
		id,
		value,
		oninput,
		disabled = false,
		clearable = false,
		onclear,
		options,
		onchange,
	}: {
		id?: string;
		value: string;
		oninput: (value: string) => void;
		disabled?: boolean;
		clearable?: boolean;
		onclear?: () => void;
		options: ComboboxOption[];
		onchange: (id: string | null) => void;
	} = $props();

	const uid = $props.id();
	const listId = `${uid}-options`;
	let open = $state(false);
	let focusedOptionId = $state<string | undefined>(undefined);
	const focusedIndex = $derived(options.findIndex((option) => option.id === focusedOptionId));
	let valueOnOpen = '';
	// A pick, Enter, or Escape writes the field itself. Ignore the change event blur would emit for that write.
	let ignoreChange = false;
	let inputRef: HTMLInputElement;
	let clearButton = $state<HTMLButtonElement>();
	const showClear = $derived(clearable && value.length > 0);

	const rememberValue = () => {
		valueOnOpen = value;
	};

	const showOptions = () => {
		open = true;
	};

	const pick = (optionId: string) => {
		open = false;
		ignoreChange = true;
		onchange(optionId);
		rememberValue();
		focusedOptionId = undefined;
	};

	const commitText = () => {
		open = false;
		ignoreChange = true;
		onchange(null);
		rememberValue();
	};

	const onInputChange = () => {
		if (ignoreChange) {
			ignoreChange = false;
			return;
		}
		if (clearable) return;
		commitText();
	};

	const clear = () => {
		inputRef.focus();
		oninput('');
		focusedOptionId = undefined;
		if (onclear) {
			open = false;
			rememberValue();
			onclear();
			return;
		}
		showOptions();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			if (open && options.length > 0) pick(options[Math.max(0, focusedIndex)].id);
			else if (value !== valueOnOpen) commitText();
			return;
		}

		if (event.key === 'Escape' && open) {
			event.preventDefault();
			event.stopPropagation();
			open = false;
			focusedOptionId = undefined;
			if (value !== valueOnOpen) {
				ignoreChange = true;
				oninput(valueOnOpen);
			}
			return;
		}

		const down = event.key === 'ArrowDown' || (event.ctrlKey && event.key === 'n');
		const up = event.key === 'ArrowUp' || (event.ctrlKey && event.key === 'p');
		if ((!down && !up) || options.length === 0) return;
		event.preventDefault();
		open = true;
		const index = focusedIndex < 0 ? (down ? 0 : options.length - 1)
			: (focusedIndex + (down ? 1 : -1) + options.length) % options.length;
		focusedOptionId = options[index].id;
		requestAnimationFrame(() => document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' }));
	};
</script>

<div class="search-combobox">
	<input
		{id}
		type="search"
		role="combobox"
		aria-autocomplete="list"
		aria-expanded={open && options.length > 0}
		aria-controls={open && options.length > 0 ? listId : undefined}
		aria-activedescendant={open && focusedIndex >= 0 ? `${listId}-${focusedIndex}` : undefined}
		autocomplete="off"
		class={{ clearable }}
		bind:this={inputRef}
		{value}
		{disabled}
		onfocus={() => {
			showOptions();
			rememberValue();
		}}
		onblur={(event) => {
			open = false;
			if (clearable && event.relatedTarget !== clearButton && value !== valueOnOpen) {
				commitText();
			}
		}}
		oninput={(event) => {
			oninput(event.currentTarget.value);
			focusedOptionId = undefined;
			showOptions();
			ignoreChange = false;
		}}
		onkeydown={onKeyDown}
		onchange={onInputChange}
	/>
	{#if showClear}
		<button
			type="button"
			class="search-clear"
			aria-label="Clear search"
			bind:this={clearButton}
			{disabled}
			onmousedown={(event) => event.preventDefault()}
			onclick={clear}
			onblur={() => {
				if (value && value !== valueOnOpen) commitText();
			}}
		>×</button>
	{/if}
	{#if open && options.length > 0}
		<div class="search-menu" id={listId} role="listbox">
			{#each options as option, index (option.id)}
				<button
					type="button"
					class={['search-item', { focused: option.id === focusedOptionId }]}
					id={`${listId}-${index}`}
					role="option"
					tabindex="-1"
					aria-selected={option.id === focusedOptionId}
					class:focused={option.id === focusedOptionId}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => pick(option.id)}
				>
					<span>{option.primary}</span>
					{#if option.secondary}
						<span class={option.tone === 'stale' ? 'search-item-stale' : 'search-item-key'}>
							{option.secondary}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style lang="scss">
	.search-combobox {
		position: relative;
		height: 2.15rem;
	}

	input {
		display: block;
		width: 100%;
		height: 100%;
		box-sizing: border-box;
		background: var(--input);
		color: var(--text);
		border: var(--input-border);
		border-radius: 0.42rem;
		padding: 0.44rem 0.52rem;
		font-size: 0.82rem;
	}

	button {
		background: var(--accent);
		color: white;
		border: none;
		border-radius: 0.42rem;
		padding: 0.45rem 0.58rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	input.clearable {
		padding-inline-end: 2rem;
	}

	input.clearable::-webkit-search-cancel-button {
		display: none;
	}

	.search-clear {
		position: absolute;
		inset-block: 0.2rem;
		inset-inline-end: 0.2rem;
		width: 1.6rem;
		min-height: 0;
		padding: 0;
		background: transparent;
		color: var(--text);
		font-size: 1.1rem;
	}

	.search-clear:hover:not(:disabled) {
		background: var(--surface-hover);
	}
	
	.search-item.focused {
		background: var(--surface-hover);
		outline: 2px solid var(--accent);
	}

	.search-menu {
		position: absolute;
		top: calc(100% + 0.28rem);
		left: 0;
		right: 0;
		max-height: 13rem;
		overflow-y: auto;
		overflow-x: hidden;
		z-index: 50;
		background: var(--surface);
		border: var(--panel-border);
		border-radius: 0.46rem;
		padding: 0.25rem;
		box-shadow: 0 8px 18px rgba(2, 6, 23, 0.55);
	}

	.search-item {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
		text-align: left;
		padding: 0.42rem 0.48rem;
		border: none;
		border-radius: 0.4rem;
		background: transparent;
		color: var(--text);
		font-size: 0.77rem;
		cursor: pointer;
	}

	.search-item:hover {
		background: var(--surface-hover);
	}

	.search-item-key {
		color: var(--muted);
		font-size: 0.68rem;
		white-space: nowrap;
		max-width: 40%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.search-item-stale {
		color: var(--accent);
		font-size: 0.68rem;
		font-weight: 500;
		letter-spacing: 0;
		text-transform: none;
		white-space: nowrap;
	}
</style>
