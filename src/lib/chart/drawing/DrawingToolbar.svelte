<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { modal } from '#lib/ui/modal.svelte.ts';
	import SheetHeading from '#lib/ui/SheetHeading.svelte';

	import ChartAction from '#lib/chart/controls/ChartAction.svelte';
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
	import DrawingToolButton from './DrawingToolButton.svelte';
	import DrawingMenuItem from './DrawingMenuItem.svelte';
	import DrawingSelection from './DrawingSelection.svelte';
	import DrawingTextEditor from './DrawingTextEditor.svelte';
	import { TOOL_GROUPS, type ToolEntry, type ToolGroup } from './tool-groups';

	const dialogTitle = $props.id();

	type FlyoutKind = 'group' | 'emoji' | 'magnet' | 'eye' | 'trash';

	let { manager: chartManager, chartRoot, mobile, open, disabled, onclose, onimportdrawings, onexportdrawings }: {
		manager: DrawingManager | null; chartRoot?: HTMLElement; mobile: boolean; open: boolean;
		disabled: boolean; onclose: () => void; onimportdrawings: () => void; onexportdrawings: () => void;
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

	let editor = $state.raw<{
		value: string; left: number; top: number; width: number;
		commit: (text: string) => void; cancel: () => void;
	}>();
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

	function closeEditor(text?: string) {
		const current = editor;
		editor = undefined;
		if (!current) return;
		if (text === undefined || text === current.value) current.cancel();
		else current.commit(text);
	}

	function openEditor(
		chartX: number, chartY: number, width: number, value: string,
		commit: (text: string) => void, cancel: () => void
	) {
		const chartRect = chartRoot?.getBoundingClientRect();
		const overlayRect = overlayEl?.getBoundingClientRect();
		const left = chartRect && overlayRect
			? Math.max(4, Math.min(chartX + chartRect.left - overlayRect.left, overlayRect.width - 180)) : chartX;
		const top = chartRect && overlayRect
			? Math.max(4, Math.min(chartY + chartRect.top - overlayRect.top, overlayRect.height - 60)) : chartY;
		editor = { value, left, top, width: Math.max(180, width), commit, cancel };
	}

	const afterRelease = (fn: () => void) => {
		const source = manager;
		if (!pressed) {
			fn();
			return;
		}
		window.addEventListener('pointerup', () => setTimeout(() => { if (source === manager) fn(); }), { once: true });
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

	function setManager(next: DrawingManager | null) {
		closeEditor();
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

	$effect(() => {
		const next = chartManager;
		untrack(() => setManager(next));
	});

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
			closeEditor();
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
<nav class={['draw-rail', { mobile }]} aria-label="Drawing tools">
	<DrawingToolButton icon="cursor" title="Cursor" active={!activeTool} onclick={selectCursor} />
	{#each TOOL_GROUPS as group (group.title)}
		<DrawingToolButton icon={group.title} title={groupTitle(group)} active={activeGroup === group.title}
			more open={flyoutOpen && flyoutGroupTitle === group.title}
			onclick={(button) => void openFlyout(button, 'group', group.title)} />
	{/each}
	<DrawingToolButton icon="emoji" title="Emojis" active={activeGroup === 'emoji'}
		more open={flyoutOpen && flyoutKind === 'emoji'} onclick={(button) => void openFlyout(button, 'emoji')} />
	<div class="rail-sep"></div>
	<DrawingToolButton icon="magnet" title={magnetTitle} active={magnetOn} more open={flyoutOpen && flyoutKind === 'magnet'}
		onmenu={(button) => void openFlyout(button, 'magnet')}
		onclick={() => { closeFlyout(); setMagnet(!magnetOn); }} />
	<DrawingToolButton icon="keep" title="Keep drawing" active={keep} onclick={toggleKeep} />
	<DrawingToolButton icon={drawingsVisible ? 'eye' : 'eyeOff'} title={eyeTitle} active={!drawingsVisible}
		more open={flyoutOpen && flyoutKind === 'eye'} onmenu={(button) => void openFlyout(button, 'eye')}
		onclick={() => { closeFlyout(); manager?.setDrawingsVisible(!manager.drawingsVisible()); }} />
	<DrawingToolButton icon="trash" title="Remove drawings" more open={flyoutOpen && flyoutKind === 'trash'}
		onclick={(button) => void openFlyout(button, 'trash')} />
</nav>
{/snippet}

{#snippet menu()}

	{#if flyoutOpen}
		<div
			class={['draw-flyout', { mobile, ready: flyoutReady }]}
			style:left="{flyoutLeft}px"
			style:top="{flyoutTop}px"
			bind:this={flyoutEl}
			role="menu"
		>
			{#if flyoutKind === 'group' && flyoutGroup}
				{#each flyoutGroup.sections as section (section)}
					<div class="fly-head">{section.header ?? flyoutGroup.title}</div>
					{#each section.tools as tool (tool.kind)}
						<DrawingMenuItem label={tool.title} hint={tool.placement} active={activeTool === tool.kind} onclick={() => arm(tool.kind)} />
					{/each}
				{/each}
			{:else if flyoutKind === 'emoji'}
				<div class="fly-head">Emojis</div>
				<div class="emoji-grid">
					{#each EMOJIS as emoji (emoji)}
						<button type="button" onclick={() => placeEmoji(emoji)}>{emoji}</button>
					{/each}
				</div>
			{:else if flyoutKind === 'magnet'}
				<div class="fly-head">Magnet</div>
				<DrawingMenuItem label="Weak magnet" hint="snaps near OHLC" active={magnetOn && magnetMode === 'weak'} onclick={() => {
						magnetMode = 'weak';
						setMagnet(true);
						closeFlyout();
					}} />
				<DrawingMenuItem label="Strong magnet" hint="always snaps to OHLC" active={magnetOn && magnetMode === 'strong'} onclick={() => {
						magnetMode = 'strong';
						setMagnet(true);
						closeFlyout();
					}} />
			{:else if flyoutKind === 'eye'}
				<div class="fly-head">Hidden drawings</div>
				{#if hiddenDrawings.length === 0}
					<DrawingMenuItem label="No hidden drawing" onclick={closeFlyout} />
				{:else}
					{#each hiddenDrawings as drawing (drawing.id)}
						<DrawingMenuItem label={toolTitle(drawing.kind)} hint="show" onclick={() => {
								manager?.setHidden(drawing.id, false);
								closeFlyout();
							}} />
					{/each}
					{#if hiddenDrawings.length > 1}
						<DrawingMenuItem label="Show all" onclick={() => {
								for (const drawing of hiddenDrawings) manager?.setHidden(drawing.id, false);
								closeFlyout();
							}} />
					{/if}
				{/if}
			{:else if flyoutKind === 'trash'}
				<DrawingMenuItem label={drawingCount
							? `Remove ${drawingCount} drawing${drawingCount === 1 ? '' : 's'}`
							: 'No drawings to remove'} onclick={() => {
						if (drawingCount > 0) manager?.clear();
						closeFlyout();
					}} />
			{/if}
		</div>
	{/if}
{/snippet}

{#if mobile}
	<dialog class="sheet" use:modal={() => ({ open: open, close: closeSheet })} aria-labelledby={dialogTitle}>
	<SheetHeading id={dialogTitle} title="Drawing tools" onclose={closeSheet} />
	<div class="content">
			{@render tools()}
			{@render menu()}
			<div class="drawing-actions">
				<ChartAction label="Import drawings" {disabled} onclick={onimportdrawings} />
				<ChartAction label="Export drawings" {disabled} onclick={onexportdrawings} />
			</div>
	</div>
</dialog>
{:else}
	{@render tools()}
{/if}

<div class="draw-overlay" bind:this={overlayEl}>
	{#if !mobile}{@render menu()}{/if}

	{#if selection.length > 0}
		<DrawingSelection title={singleSelection ? toolTitle(singleSelection.kind) : selection.length + ' drawings'}
			anchor={singleSelection && isAnchorable(singleSelection.kind)
				? { id: singleSelection.id, anchored: Boolean(singleSelection.anchored) } : undefined}
			ontoggleanchor={(id) => manager?.toggleAnchored(id)}
			onhide={() => { for (const drawing of selection) manager?.setHidden(drawing.id, true); }}
			onremove={() => { for (const drawing of selection) if (!drawing.locked) manager?.remove(drawing.id); }} />
	{/if}
	{#if editor}
		{#key editor}
			<DrawingTextEditor value={editor.value} left={editor.left} top={editor.top} width={editor.width} onfinish={closeEditor} />
		{/key}
	{/if}
	{#if selection.length === 0 && hint}
		<p class="draw-status">{hint}</p>
	{/if}
	<input bind:this={imageFile} type="file" accept="image/png,image/jpeg,image/webp" hidden onchange={() => void onImageFile()} />
</div>

<style lang="scss">
	@use "/src/lib/ui/sheet";
	@include sheet.sheet;
	.drawing-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.85rem; }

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

	.draw-flyout.mobile .emoji-grid { grid-template-columns: repeat(auto-fit, minmax(32px, 1fr)); }

	.rail-sep {
		width: 32px;
		height: 1px;
		background: var(--border);
		margin: 6px 0;
		flex: none;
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
