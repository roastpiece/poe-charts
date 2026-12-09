<script lang="ts">
	let { league, leagues, disabled, onchange }: { league: string; leagues: string[]; disabled: boolean; onchange: () => void } = $props();
</script>

<label class="league-choice"><span class="sr-only">League</span>
		<select form="overview-filters" name="league" value={league} {disabled} {onchange}>
			{#if !league}<option value="">No leagues</option>{/if}
			{#each leagues as name (name)}
				<option value={name} selected={name === league}>{name}</option>
			{/each}
		</select>
	</label>

<style lang="scss">
	.league-choice { min-width: 0; }
	select { width: 100%; max-width: 16rem; text-overflow: ellipsis; }
</style>
