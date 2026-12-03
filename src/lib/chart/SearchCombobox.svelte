<script lang="ts">
	export type ComboboxOption = {
		id: string;
		primary: string;
		secondary?: string;
		tone?: 'muted' | 'stale';
	};
	
	export const focus = () => {
		inputRef.focus();
	};

	let {
		id,
		value = $bindable(),
		disabled = false,
		clearable = false,
		onclear,
		options,
		onchange,
	}: {
		id?: string;
		value: string;
		disabled?: boolean;
		clearable?: boolean;
		onclear?: () => void;
		options: ComboboxOption[];
		onchange: (id: string | null) => void;
	} = $props();

	let open = $state(false);
	let focusedOptionId = $state<string | undefined>(undefined);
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
		inputRef.blur();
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
		value = '';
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
		if (event.key === 'Enter') {
			event.preventDefault();
			event.stopPropagation();
			if (open && options.length > 0) {
				if (focusedOptionId == null) {
					focusedOptionId = options[0].id;
				} else {
					const index = options.findIndex((option) => option.id === focusedOptionId);
					focusedOptionId = options[index + 1]?.id;
				}
				pick(focusedOptionId);
				return;
			}
		}

		if (event.key === 'Escape' && open) {
			event.preventDefault();
			open = false;
			if (value !== valueOnOpen) {
				ignoreChange = true;
				value = valueOnOpen;
			}
			inputRef.blur();
		}
		
		if ((
			 event.key === 'ArrowDown'
			 || (event.key === 'Tab' && !showClear)
			 || (event.ctrlKey && event.key === 'n')
			) && open && options.length > 0
		) {
			event.preventDefault();
			if (focusedOptionId == null) {
				focusedOptionId = options[0].id;
			} else {
				const index = options.findIndex((option) => option.id === focusedOptionId);
				focusedOptionId = options[index + 1]?.id;
			}
		}
		
		if ((
			 event.key === 'ArrowUp'
			 || (event.key === 'Tab' && event.shiftKey && !showClear)
			 || (event.ctrlKey && event.key === 'p')
			) && open && options.length > 0
		) {
			event.preventDefault();
			if (focusedOptionId == null) {
				focusedOptionId = options[options.length - 1].id;
			} else {
				const index = options.findIndex((option) => option.id === focusedOptionId);
				focusedOptionId = options[index - 1]?.id;
			}
		}
	};
</script>

<div class="search-combobox">
	<input
		{id}
		type="search"
		class:clearable
		bind:this={inputRef}
		bind:value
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
		oninput={() => {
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
		<div class="search-menu">
			{#each options as option (option.id)}
				<button
					type="button"
					class="search-item"
					class:focused={option.id === focusedOptionId}
					onmousedown={(event) => {
						event.preventDefault();
						pick(option.id);
					}}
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

<style>
	.search-combobox {
		position: relative;
		height: 2rem;
	}

	input {
		display: block;
		width: 100%;
		height: 100%;
		box-sizing: border-box;
		background: #0f172a;
		color: #e2e8f0;
		border: 1px solid #334155;
		border-radius: 0.42rem;
		padding: 0.44rem 0.52rem;
		font-size: 0.82rem;
	}

	button {
		background: #0369a1;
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
		padding: 0;
		background: transparent;
		color: #e2e8f0;
		font-size: 1.1rem;
	}

	.search-clear:hover:not(:disabled) {
		background: #172036;
	}
	
	.search-item.focused {
		background: #172036;
		outline: 2px solid #0369a1;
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
		background: #0b1220;
		border: 1px solid #334155;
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
		color: #e2e8f0;
		font-size: 0.77rem;
		cursor: pointer;
	}

	.search-item:hover {
		background: #172036;
	}

	.search-item-key {
		color: #94a3b8;
		font-size: 0.68rem;
		white-space: nowrap;
		max-width: 40%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.search-item-stale {
		color: #fcd34d;
		font-size: 0.68rem;
		font-weight: 500;
		letter-spacing: 0;
		text-transform: none;
		white-space: nowrap;
	}
</style>
