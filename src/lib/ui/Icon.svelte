<script lang="ts">
	let { name, size = 28 }: { name: string; size?: number } = $props();
</script>

<svg viewBox="0 0 28 28" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.2"
	stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	{#if name === 'cursor'}
		<path d="M9 5.5v15l4-3.8 2.6 5.8 2.2-1-2.6-5.7 5.6-.3z"/>
	{:else if name === 'Trend tools'}
		<path d="M7.8 20.2 20.2 7.8"/>
		<circle cx="6.5" cy="21.5" r="1.8"/>
		<circle cx="21.5" cy="6.5" r="1.8"/>
	{:else if name === 'Gann and Fibonacci tools'}
		<path d="M4.5 7h19M4.5 12h19M4.5 16.5h19M4.5 21h19"/>
		<path d="M7 21 21 7" stroke-dasharray="2 2"/>
	{:else if name === 'Patterns'}
		<path d="m4.5 19 5-9 5 6 4.5-9.5 4.5 7"/>
		<circle cx="4.5" cy="19" r="1.3"/>
		<circle cx="9.5" cy="10" r="1.3"/>
		<circle cx="14.5" cy="16" r="1.3"/>
		<circle cx="19" cy="6.5" r="1.3"/>
		<circle cx="23.5" cy="13.5" r="1.3"/>
	{:else if name === 'Forecasting and measurement tools'}
		<rect x="5" y="5" width="18" height="8" rx="1"/>
		<rect x="5" y="13" width="18" height="10" rx="1"/>
		<path d="M5 13h18" stroke-width="1.6"/>
	{:else if name === 'Geometric shapes'}
		<path d="M5.5 18c3-7 6.5 1 9.5-4.5S20 6 22.5 9"/>
		<rect x="6" y="5" width="7" height="6" rx="1"/>
		<circle cx="19" cy="20" r="3.5"/>
	{:else if name === 'Annotation tools'}
		<path d="M7 7h14M14 7v15M11 22h6"/>
	{:else if name === 'emoji'}
		<circle cx="14" cy="14" r="8.5"/>
		<path d="M10.5 16.2c1.8 2 5.2 2 7 0"/>
		<circle cx="11" cy="12" r=".6" fill="currentColor"/>
		<circle cx="17" cy="12" r=".6" fill="currentColor"/>
	{:else if name === 'magnet'}
		<path d="M8 6v8a6 6 0 0 0 12 0V6h-4v8a2 2 0 0 1-4 0V6z"/>
		<path d="M8 9.5h4M16 9.5h4"/>
	{:else if name === 'keep'}
		<path d="m17.5 5.5 5 5L11 22H6v-5z"/>
		<path d="m15 8 5 5"/>
	{:else if name === 'eye'}
		<path d="M4 14c2.6-4.6 6-7 10-7s7.4 2.4 10 7c-2.6 4.6-6 7-10 7s-7.4-2.4-10-7z"/>
		<circle cx="14" cy="14" r="3"/>
	{:else if name === 'eyeOff'}
		<path d="M4 14c2.6-4.6 6-7 10-7s7.4 2.4 10 7c-2.6 4.6-6 7-10 7s-7.4-2.4-10-7z"/>
		<circle cx="14" cy="14" r="3"/>
		<path d="M6 22 22 6"/>
	{:else if name === 'pairs'}
		<rect x="5" y="6" width="18" height="16" rx="2"/>
		<path d="M10 11h9m-9 6h9M8 11h.1M8 17h.1"/>
	{:else if name === 'search'}
		<circle cx="12.3" cy="12.3" r="5.8"/>
		<path d="m16.5 16.5 5 5"/>
	{:else if name === 'filter'}
		<path d="M5.5 6.5h17l-6.2 7.6v7.2l-4.6 2.2v-9.4z"/>
	{:else if name === 'indicators'}
		<path d="M5 6v16h18M8 17l4-5 4 2 6-7"/>
	{:else if name === 'settings'}
		<circle cx="14" cy="14" r="3"/>
		<circle cx="14" cy="14" r="7"/>
		<circle cx="14" cy="14" r="8" pathLength="32" stroke-width="3" stroke-linecap="butt" stroke-dasharray="2 2"/>
	{:else if name === 'close'}
		<path d="m8 8 12 12M20 8 8 20"/>
	{:else if name === 'chevron-right'}
		<path d="m10.5 7 7 7-7 7"/>
	{:else if name === 'chevron-down'}
		<path d="m7 10.5 7 7 7-7"/>
	{:else if name === 'chevron-up'}
		<path d="m7 17.5 7-7 7 7"/>
	{:else if name === 'trash'}
		<path d="M6 8h16M11 8V5.5h6V8M8 8l1 14.5h10L20 8M12 12v7M16 12v7"/>
	{:else if name === 'download'}
		<path d="M14 5v12M9 12.5l5 5 5-5M6 22h16"/>
	{:else if name === 'upload'}
		<path d="M14 18V6M9 10.5l5-5 5 5M6 22h16"/>
	{:else if name === 'anchor'}
		<circle cx="14" cy="7.5" r="2.3"/>
		<path d="M14 9.8V23M9.5 13h9M6.5 16.5c0 4 3.5 6.5 7.5 6.5s7.5-2.5 7.5-6.5"/>
	{/if}
</svg>

<style lang="scss">
	svg { display: block; flex: none; }
</style>
