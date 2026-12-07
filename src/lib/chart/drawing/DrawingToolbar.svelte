<script lang="ts">
	import { onMount, tick, type Snippet } from 'svelte';
	import Sheet from '#lib/Sheet.svelte';
	import {
		cacheImage,
		decodeImage,
		isAnchorable,
		type Drawing,
		type DrawingKind,
		type DrawingManager,
		type MagnetMode,
		type TableCellRef
	} from 'lightweight-charts-drawing';
	import { ICONS } from './icons';
	import { TOOL_GROUPS, type ToolEntry, type ToolGroup } from './tool-groups';

	type FlyoutKind = 'group' | 'emoji' | 'magnet' | 'eye' | 'trash';

	let { getChartRoot, mobile, open, actions, onclose }: {
		getChartRoot: () => HTMLElement | null;
		mobile: boolean;
		open: boolean;
		actions: Snippet;
		onclose: () => void;
	} = $props();

	const closeSheet = () => {
		closeFlyout();
		onclose();
	};

	const EMOJIS = [
		'🚀', '📈', '📉', '💰', '💵', '🔥', '⚡', '🎯', '✅', '❌', '⚠️', '⭐', '🔔', '⏰', '💡', '📌',
		'🐂', '🐻', '🐳', '🦄', '👍', '👎', '👀', '💎', '😀', '😎', '🤔', '😱', '🤯', '🥳', '😭', '🙏'
	];

	const TOOLS = new Map<string, ToolEntry & { group: string }>();
	for (const group of TOOL_GROUPS) {
		for (const section of group.sections) {
			for (const tool of section.tools) TOOLS.set(tool.kind, { ...tool, group: group.title });
		}
	}
	TOOLS.set('font-icon', { kind: 'font-icon', title: 'Emoji', placement: '1 click', group: 'emoji' });

	let manager: DrawingManager | null = null;
	let unsubs: Array<() => void> = [];

	let activeTool = $state<string | null>(null);
	let activeGroup = $state<string | null>(null);
	let drawingsVisible = $state(true);
	let hiddenDrawings = $state<Drawing[]>([]);
	let selection = $state<Drawing[]>([]);
	let drawingCount = $state(0);
	let hint = $state<string | null>(null);
	let magnetMode = $state<Exclude<MagnetMode, 'off'>>('weak');
	let magnetOn = $state(false);
	let keep = $state(false);

	let flyoutOpen = $state(false);
	let flyoutReady = $state(false);
	let flyoutLeft = $state(0);
	let flyoutTop = $state(0);
	let flyoutKind = $state<FlyoutKind | null>(null);
	let flyoutGroupTitle = $state<string | null>(null);
	let openBtn: HTMLElement | null = null;

	let editorOpen = $state(false);
	let editorValue = $state('');
	let editorLeft = $state(0);
	let editorTop = $state(0);
	let editorWidth = $state(180);
	let editorEl = $state<HTMLTextAreaElement | undefined>(undefined);
	let commit: ((text: string) => void) | null = null;
	let cancelEdit: (() => void) | null = null;
	let pressed = false;

	let overlayEl = $state<HTMLDivElement | undefined>(undefined);
	let flyoutEl = $state<HTMLDivElement | undefined>(undefined);
	let imageFile = $state<HTMLInputElement | undefined>(undefined);

	const magnetTitle = $derived(`Magnet mode: ${magnetOn ? `${magnetMode} magnet` : 'off'}`);
	const eyeTitle = $derived(drawingsVisible ? 'Hide all drawings' : 'Show all drawings');
	const flyoutGroup = $derived(
		flyoutGroupTitle ? TOOL_GROUPS.find((group) => group.title === flyoutGroupTitle) ?? null : null
	);
	const singleSelection = $derived(selection.length === 1 ? selection[0] : null);

	const refreshHint = () => {
		const kind = manager?.tool() ?? null;
		const tool = kind ? TOOLS.get(kind) : undefined;
		if (tool) {
			hint = `${tool.title}: ${tool.placement} on the chart. Esc cancels. Shift keeps 45° steps.`;
			return;
		}
		if ((manager?.selection().length ?? 0) > 0) {
			hint = 'Drag the points or the body to edit. Ctrl + drag clones, Del removes, Esc deselects.';
			return;
		}
		hint = null;
	};

	const refreshTool = () => {
		activeTool = manager?.tool() ?? null;
		activeGroup = activeTool ? (TOOLS.get(activeTool)?.group ?? null) : null;
		refreshHint();
	};

	const refreshLists = () => {
		if (!manager) {
			selection = [];
			hiddenDrawings = [];
			drawingCount = 0;
			drawingsVisible = true;
			refreshHint();
			return;
		}
		const selected = new Set(manager.selection());
		const drawings = manager.drawings();
		selection = drawings.filter((drawing) => selected.has(drawing.id));
		hiddenDrawings = drawings.filter((drawing) => drawing.hidden);
		drawingCount = drawings.length;
		drawingsVisible = manager.drawingsVisible();
		refreshHint();
	};

	const closeFlyout = () => {
		flyoutOpen = false;
		flyoutReady = false;
		flyoutKind = null;
		flyoutGroupTitle = null;
		openBtn = null;
	};

	const positionFlyout = (btn: HTMLElement) => {
		if (!overlayEl || !flyoutEl) return;
		const main = overlayEl.getBoundingClientRect();
		const bounds = btn.getBoundingClientRect();
		flyoutLeft = bounds.right - main.left + 6;
		flyoutTop = Math.max(6, Math.min(bounds.top - main.top, main.height - flyoutEl.offsetHeight - 6));
	};

	const openFlyout = async (btn: HTMLElement, kind: FlyoutKind, groupTitle: string | null = null) => {
		if (openBtn === btn && flyoutOpen) {
			closeFlyout();
			return;
		}
		closeFlyout();
		openBtn = btn;
		flyoutKind = kind;
		flyoutGroupTitle = groupTitle;
		flyoutReady = false;
		flyoutOpen = true;
		await tick();
		if (!mobile) positionFlyout(btn);
		flyoutReady = true;
	};

	const arm = (kind: string) => {
		closeFlyout();
		if (!manager) return;
		if (kind === 'image') {
			imageFile?.click();
			return;
		}
		manager.setTool(kind as DrawingKind);
		if (mobile) closeSheet();
	};

	const selectCursor = () => {
		closeFlyout();
		manager?.setTool(null);
	};

	const setMagnet = (on: boolean) => {
		magnetOn = on;
		manager?.setMagnet(on ? magnetMode : 'off');
	};

	const toggleKeep = () => {
		keep = !keep;
		manager?.setStayInDrawingMode(keep);
	};

	const placeEmoji = (glyph: string) => {
		closeFlyout();
		manager?.setTool('font-icon', { glyph });
		if (mobile) closeSheet();
	};

	const toolTitle = (kind: string) => TOOLS.get(kind)?.title ?? kind;

	const groupTitle = (group: ToolGroup) => {
		if (activeGroup === group.title && activeTool) {
			return `${group.title}: ${toolTitle(activeTool)}`;
		}
		return group.title;
	};

	const onImageFile = async () => {
		const file = imageFile?.files?.[0];
		if (!file || !manager || !imageFile) return;
		try {
			const url = await new Promise<string>((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(String(reader.result));
				reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
				reader.readAsDataURL(file);
			});
			const image = await decodeImage(url);
			const name = `${Date.now().toString(36)}-${file.name}`;
			cacheImage(name, image);
			manager.addImage({ name, width: image.width, height: image.height });
			if (mobile) closeSheet();
		} finally {
			imageFile.value = '';
		}
	};

	const placeEditor = (chartX: number, chartY: number, width: number) => {
		const chartRoot = getChartRoot();
		if (!overlayEl || !chartRoot) {
			editorLeft = chartX;
			editorTop = chartY;
			editorWidth = Math.max(180, width);
			return;
		}
		const chartRect = chartRoot.getBoundingClientRect();
		const overlayRect = overlayEl.getBoundingClientRect();
		const x = chartX + (chartRect.left - overlayRect.left);
		const y = chartY + (chartRect.top - overlayRect.top);
		editorLeft = Math.max(4, Math.min(x, overlayRect.width - 180));
		editorTop = Math.max(4, Math.min(y, overlayRect.height - 60));
		editorWidth = Math.max(180, width);
	};

	const closeEditor = (ok: boolean) => {
		if (!editorOpen) return;
		editorOpen = false;
		const accept = commit;
		const reject = cancelEdit;
		commit = null;
		cancelEdit = null;
		if (ok) accept?.(editorValue);
		else reject?.();
	};

	const openEditor = (
		chartX: number,
		chartY: number,
		width: number,
		value: string,
		onCommit: (text: string) => void,
		onCancel: () => void
	) => {
		commit = (text) => {
			if (text !== value) onCommit(text);
			else onCancel();
		};
		cancelEdit = onCancel;
		placeEditor(chartX, chartY, width);
		editorValue = value;
		editorOpen = true;
		void tick().then(() => {
			editorEl?.focus();
			editorEl?.select();
		});
	};

	const afterRelease = (fn: () => void) => {
		if (!pressed) {
			fn();
			return;
		}
		window.addEventListener('pointerup', () => setTimeout(fn), { once: true });
	};

	const onEditorKey = (event: KeyboardEvent) => {
		event.stopPropagation();
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			closeEditor(true);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			closeEditor(false);
		}
	};

	const bindManager = (next: DrawingManager) => {
		next.setMagnet(magnetOn ? magnetMode : 'off');
		next.setStayInDrawingMode(keep);
		unsubs = [
			next.on('tool', () => refreshTool()),
			next.on('change', () => refreshLists()),
			next.on('selection', () => refreshLists()),
			next.on('update', () => refreshLists()),
			next.on('remove', () => refreshLists()),
			next.on('visibility', () => refreshLists()),
			next.on('textEdit', (drawing, point) => {
				const setText = (text: string) => {
					const current = manager?.get(drawing.id);
					if (current && current.text !== text) manager?.update({ ...current, text });
				};
				afterRelease(() => openEditor(point.x + 8, point.y - 16, 0, drawing.text ?? '', setText, () => {}));
			}),
			next.on('tableEdit', (drawing, cell: TableCellRef, box) => {
				const cells = drawing.style.tableCells;
				afterRelease(() =>
					openEditor(
						box.left,
						box.top,
						box.width,
						cells?.[cell[0]]?.[cell[1]] ?? '',
						(text) => {
							manager?.setTableCellText(drawing.id, cell, text);
							manager?.endTableEdit();
						},
						() => manager?.endTableEdit()
					)
				);
			})
		];
		refreshTool();
		refreshLists();
	};

	export function setManager(next: DrawingManager | null) {
		closeEditor(false);
		closeFlyout();
		for (const off of unsubs) off();
		unsubs = [];
		manager = next;
		if (!manager) {
			activeTool = null;
			activeGroup = null;
			selection = [];
			hiddenDrawings = [];
			drawingCount = 0;
			drawingsVisible = true;
			refreshHint();
			return;
		}
		bindManager(manager);
	}

	onMount(() => {
		const onPointerDown = () => {
			pressed = true;
		};
		const onPointerUp = () => {
			pressed = false;
		};
		const onDocumentPointerDown = (event: PointerEvent) => {
			if (!flyoutOpen) return;
			const target = event.target as Node;
			if (flyoutEl?.contains(target) || openBtn?.contains(target)) return;
			closeFlyout();
		};
		const onDocumentKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') closeFlyout();
		};
		window.addEventListener('pointerdown', onPointerDown, true);
		window.addEventListener('pointerup', onPointerUp, true);
		document.addEventListener('pointerdown', onDocumentPointerDown);
		document.addEventListener('keydown', onDocumentKeyDown);
		return () => {
			closeEditor(false);
			for (const off of unsubs) off();
			unsubs = [];
			window.removeEventListener('pointerdown', onPointerDown, true);
			window.removeEventListener('pointerup', onPointerUp, true);
			document.removeEventListener('pointerdown', onDocumentPointerDown);
			document.removeEventListener('keydown', onDocumentKeyDown);
		};
	});
</script>

{#snippet tools()}
<nav class="draw-rail" class:mobile aria-label="Drawing tools">
	<button type="button" class="tool" class:active={!activeTool} title="Cursor" onclick={selectCursor}>
		{@html ICONS.cursor}
	</button>
	{#each TOOL_GROUPS as group}
		<button
			type="button"
			class="tool"
			class:active={activeGroup === group.title}
			class:open={flyoutOpen && flyoutGroupTitle === group.title}
			title={groupTitle(group)}
			onclick={(event) => void openFlyout(event.currentTarget, 'group', group.title)}
		>
			{@html ICONS[group.title] ?? ICONS.cursor}
			<span class="more"></span>
		</button>
	{/each}
	<button
		type="button"
		class="tool"
		class:active={activeGroup === 'emoji'}
		class:open={flyoutOpen && flyoutKind === 'emoji'}
		title="Emojis"
		onclick={(event) => void openFlyout(event.currentTarget, 'emoji')}
	>
		{@html ICONS.emoji}
		<span class="more"></span>
	</button>
	<div class="rail-sep"></div>
	<button
		type="button"
		class="tool"
		class:active={magnetOn}
		class:open={flyoutOpen && flyoutKind === 'magnet'}
		title={magnetTitle}
		onclick={(event) => {
			const target = event.target as HTMLElement;
			if (target.classList.contains('more')) {
				void openFlyout(event.currentTarget, 'magnet');
				return;
			}
			closeFlyout();
			setMagnet(!magnetOn);
		}}
	>
		{@html ICONS.magnet}
		<span class="more"></span>
	</button>
	<button type="button" class="tool" class:active={keep} title="Keep drawing" onclick={toggleKeep}>
		{@html ICONS.keep}
	</button>
	<button
		type="button"
		class="tool"
		class:active={!drawingsVisible}
		class:open={flyoutOpen && flyoutKind === 'eye'}
		title={eyeTitle}
		onclick={(event) => {
			const target = event.target as HTMLElement;
			if (target.classList.contains('more')) {
				void openFlyout(event.currentTarget, 'eye');
				return;
			}
			closeFlyout();
			manager?.setDrawingsVisible(!manager.drawingsVisible());
		}}
	>
		{@html drawingsVisible ? ICONS.eye : ICONS.eyeOff}
		<span class="more"></span>
	</button>
	<button
		type="button"
		class="tool"
		class:open={flyoutOpen && flyoutKind === 'trash'}
		title="Remove drawings"
		onclick={(event) => void openFlyout(event.currentTarget, 'trash')}
	>
		{@html ICONS.trash}
		<span class="more"></span>
	</button>
</nav>
{/snippet}

{#snippet menu()}

	{#if flyoutOpen}
		<div
			class="draw-flyout"
			class:mobile
			class:ready={flyoutReady}
			style:left="{flyoutLeft}px"
			style:top="{flyoutTop}px"
			bind:this={flyoutEl}
			role="menu"
		>
			{#if flyoutKind === 'group' && flyoutGroup}
				{#each flyoutGroup.sections as section}
					<div class="fly-head">{section.header ?? flyoutGroup.title}</div>
					{#each section.tools as tool}
						<button
							type="button"
							class="fly-item"
							class:active={activeTool === tool.kind}
							onclick={() => arm(tool.kind)}
						>
							<span>{tool.title}</span>
							<span class="hint">{tool.placement}</span>
						</button>
					{/each}
				{/each}
			{:else if flyoutKind === 'emoji'}
				<div class="fly-head">Emojis</div>
				<div class="emoji-grid">
					{#each EMOJIS as emoji}
						<button type="button" onclick={() => placeEmoji(emoji)}>{emoji}</button>
					{/each}
				</div>
			{:else if flyoutKind === 'magnet'}
				<div class="fly-head">Magnet</div>
				<button
					type="button"
					class="fly-item"
					class:active={magnetOn && magnetMode === 'weak'}
					onclick={() => {
						magnetMode = 'weak';
						setMagnet(true);
						closeFlyout();
					}}
				>
					<span>Weak magnet</span>
					<span class="hint">snaps near OHLC</span>
				</button>
				<button
					type="button"
					class="fly-item"
					class:active={magnetOn && magnetMode === 'strong'}
					onclick={() => {
						magnetMode = 'strong';
						setMagnet(true);
						closeFlyout();
					}}
				>
					<span>Strong magnet</span>
					<span class="hint">always snaps to OHLC</span>
				</button>
			{:else if flyoutKind === 'eye'}
				<div class="fly-head">Hidden drawings</div>
				{#if hiddenDrawings.length === 0}
					<button type="button" class="fly-item" onclick={closeFlyout}>
						<span>No hidden drawing</span>
					</button>
				{:else}
					{#each hiddenDrawings as drawing (drawing.id)}
						<button
							type="button"
							class="fly-item"
							onclick={() => {
								manager?.setHidden(drawing.id, false);
								closeFlyout();
							}}
						>
							<span>{toolTitle(drawing.kind)}</span>
							<span class="hint">show</span>
						</button>
					{/each}
					{#if hiddenDrawings.length > 1}
						<button
							type="button"
							class="fly-item"
							onclick={() => {
								for (const drawing of hiddenDrawings) manager?.setHidden(drawing.id, false);
								closeFlyout();
							}}
						>
							<span>Show all</span>
						</button>
					{/if}
				{/if}
			{:else if flyoutKind === 'trash'}
				<button
					type="button"
					class="fly-item"
					onclick={() => {
						if (drawingCount > 0) manager?.clear();
						closeFlyout();
					}}
				>
					<span>
						{drawingCount
							? `Remove ${drawingCount} drawing${drawingCount === 1 ? '' : 's'}`
							: 'No drawings to remove'}
					</span>
				</button>
			{/if}
		</div>
	{/if}
{/snippet}

{#if mobile}
	<Sheet {open} title="Drawing tools" onclose={closeSheet}>
		{@render tools()}
		{@render menu()}
		{@render actions()}
	</Sheet>
{:else}
	{@render tools()}
{/if}

<div class="draw-overlay" bind:this={overlayEl}>
	{#if !mobile}{@render menu()}{/if}

	{#if selection.length > 0}
		<div class="draw-selbar">
			<span class="title">
				{singleSelection ? toolTitle(singleSelection.kind) : `${selection.length} drawings`}
			</span>
			{#if singleSelection && isAnchorable(singleSelection.kind)}
				<button
					type="button"
					class="tool"
					class:active={Boolean(singleSelection.anchored)}
					title={singleSelection.anchored
						? 'Anchored: keeps its place on the pane (click to unanchor)'
						: 'Anchor drawing: keep its place on the pane when the chart scrolls'}
					onclick={() => manager?.toggleAnchored(singleSelection.id)}
				>
					{@html ICONS.anchor}
				</button>
			{/if}
			<button
				type="button"
				class="tool"
				title="Hide (the eye button's menu shows it again)"
				onclick={() => {
					for (const drawing of selection) manager?.setHidden(drawing.id, true);
				}}
			>
				{@html ICONS.eyeOff}
			</button>
			<button
				type="button"
				class="tool"
				title="Remove"
				onclick={() => {
					for (const drawing of selection) {
						if (!drawing.locked) manager?.remove(drawing.id);
					}
				}}
			>
				{@html ICONS.trash}
			</button>
		</div>
	{/if}

	<textarea
		class="draw-editor"
		hidden={!editorOpen}
		bind:this={editorEl}
		bind:value={editorValue}
		spellcheck="false"
		onkeydown={onEditorKey}
		onblur={() => closeEditor(true)}
		style:left="{editorLeft}px"
		style:top="{editorTop}px"
		style:width="{editorWidth}px"
	></textarea>
	{#if selection.length === 0 && hint}
		<p class="draw-status">{hint}</p>
	{/if}
	<input bind:this={imageFile} type="file" accept="image/png,image/jpeg,image/webp" hidden onchange={() => void onImageFile()} />
</div>

<style>
	.draw-rail {
		width: 52px;
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		padding: 6px 0;
		overflow-y: auto;
		background: var(--surface);
		border-right: 1px solid var(--surface-hover);
		z-index: 2;
	}

	.draw-rail.mobile {
		width: 100%;
		flex-direction: row;
		flex-wrap: wrap;
		border: 0;
		overflow: visible;
	}

	.draw-rail.mobile .rail-sep { display: none; }

	.draw-flyout.mobile {
		position: static;
		margin-top: 0.6rem;
		min-width: 0;
		max-height: min(32dvh, 18rem);
	}

	.draw-flyout.mobile .fly-item { white-space: normal; min-height: 34px; height: auto; }
	.draw-flyout.mobile .emoji-grid { grid-template-columns: repeat(auto-fit, minmax(32px, 1fr)); }

	.rail-sep {
		width: 32px;
		height: 1px;
		background: var(--border);
		margin: 6px 0;
		flex: none;
	}

	.tool {
		position: relative;
		width: 40px;
		height: 36px;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: 4px;
		background: none;
		color: var(--text);
		cursor: pointer;
		padding: 0;
	}

	.tool:hover,
	.tool.open {
		background: var(--surface-hover);
	}

	.tool.active {
		color: var(--accent);
	}

	.tool :global(svg) {
		width: 28px;
		height: 28px;
		display: block;
	}

	.tool .more {
		position: absolute;
		right: 0;
		bottom: 0;
		width: 14px;
		height: 14px;
	}

	.tool .more::after {
		content: '';
		position: absolute;
		right: 2px;
		bottom: 2px;
		border-left: 4px solid transparent;
		border-bottom: 4px solid var(--muted);
		pointer-events: none;
	}

	.tool:hover .more::after {
		border-bottom-color: var(--text);
	}

	.draw-overlay {
		position: absolute;
		inset: 0;
		z-index: 20;
		pointer-events: none;
	}

	.draw-flyout {
		position: absolute;
		z-index: 21;
		min-width: 250px;
		max-height: calc(100% - 12px);
		overflow-y: auto;
		padding: 6px 0;
		background: var(--surface-raised);
		border-radius: 6px;
		box-shadow:
			0 2px 4px rgba(0, 0, 0, 0.2),
			0 8px 24px rgba(0, 0, 0, 0.5);
		pointer-events: auto;
		visibility: hidden;
	}

	.draw-flyout.ready {
		visibility: visible;
	}

	.fly-head {
		padding: 10px 16px 4px;
		font-size: 11px;
		letter-spacing: 0.4px;
		text-transform: uppercase;
		color: var(--muted);
	}

	.fly-head:first-child {
		padding-top: 4px;
	}

	.fly-item {
		display: flex;
		align-items: center;
		gap: 16px;
		width: 100%;
		height: 34px;
		padding: 0 16px;
		border: 0;
		border-radius: 0;
		background: none;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		white-space: nowrap;
		font: inherit;
		font-weight: 400;
	}

	.fly-item:hover {
		background: var(--surface-hover);
	}

	.fly-item.active {
		color: var(--accent);
	}

	.fly-item .hint {
		margin-left: auto;
		font-size: 11px;
		color: var(--muted);
	}

	.emoji-grid {
		display: grid;
		grid-template-columns: repeat(8, 36px);
		gap: 2px;
		padding: 4px 10px 6px;
	}

	.emoji-grid button {
		width: 36px;
		height: 36px;
		border: 0;
		border-radius: 4px;
		background: none;
		font-size: 22px;
		cursor: pointer;
		padding: 0;
	}

	.emoji-grid button:hover {
		background: var(--surface-hover);
	}

	.draw-selbar {
		position: absolute;
		z-index: 10;
		top: 10px;
		left: calc(26px + 50%);
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 3px;
		background: var(--surface-raised);
		border-radius: 6px;
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
		pointer-events: auto;
	}

	.draw-selbar .title {
		padding: 0 10px;
		color: var(--muted);
		white-space: nowrap;
		font-size: 13px;
	}

	.draw-selbar .tool {
		width: 34px;
		height: 30px;
	}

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

	.draw-editor[hidden] {
		display: none;
	}

	.draw-status {
		position: absolute;
		top: 8px;
		right: 76px;
		left: auto;
		max-width: min(520px, 46%);
		margin: 0;
		padding: 3px 8px;
		border-radius: 4px;
		background: rgba(11, 18, 32, 0.82);
		color: #cbd5e1;
		font-size: 12px;
		line-height: 1.35;
		text-align: right;
		pointer-events: none;
	}
</style>
