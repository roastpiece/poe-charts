<script lang="ts">
	export type ComboboxOption = {
		id: string;
		primary: string;
		secondary?: string;
		tone?: 'muted' | 'stale';
	};

	let {
		value = $bindable(),
		open = $bindable(false),
		disabled = false,
		options,
		onchange,
		onkeydown,
		onpick
	}: {
		value: string;
		open: boolean;
		disabled?: boolean;
		options: ComboboxOption[];
		onchange: () => void;
		onkeydown: (event: KeyboardEvent) => void;
		onpick: (id: string) => void;
	} = $props();
</script>

<div class="search-combobox">
	<input
		type="search"
		bind:value
		{disabled}
		onfocus={() => (open = true)}
		oninput={() => (open = true)}
		onkeydown={(event) => onkeydown(event)}
		onblur={() => setTimeout(() => (open = false), 120)}
		{onchange}
	/>
	{#if open && options.length > 0}
		<div class="search-menu">
			{#each options as option (option.id)}
				<button
					type="button"
					class="search-item"
					onmousedown={(event) => {
						event.preventDefault();
						onpick(option.id);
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
	}

	input {
		display: block;
		width: 100%;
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
