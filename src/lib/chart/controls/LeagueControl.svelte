<script lang="ts">
	import SearchCombobox, { type ComboboxOption } from '#lib/ui/SearchCombobox.svelte';

	import { filterLeagueOptions, leagueStaleHint } from '#lib/chart/ranges.ts';
	import type { LeagueOption } from '#lib/chart/types.ts';
	let { league, options, showPast, disabled, onchange }: {
		league: string; options: LeagueOption[]; showPast: boolean; disabled: boolean; onchange: (name: string) => void;
	} = $props();
	let leagueInput = $derived(league);
	const leagueChoices = $derived<ComboboxOption[]>(
		filterLeagueOptions(options, leagueInput, league, showPast).map((option) => {
			const hint = leagueStaleHint(option.latest);
			return { id: option.name, primary: option.name, secondary: hint || undefined, tone: hint ? 'stale' : undefined };
		})
	);
	const chooseLeague = (id: string | null) => {
		const selected = id ?? leagueChoices.find((entry) => entry.primary.toLowerCase() === leagueInput.trim().toLowerCase())?.id;
		leagueInput = selected ?? league;
		if (selected && selected !== league) onchange(selected);
	};
</script>

<div class="league-choice">
	<label class="sr-only" for="chart-league-input">League</label>
	<SearchCombobox id="chart-league-input" value={leagueInput} oninput={(value) => { leagueInput = value; }}
		disabled={disabled || !options.length} options={leagueChoices} onchange={chooseLeague} />
</div>

<style lang="scss">
	.league-choice { width: clamp(8rem, 22vw, 16rem); }
	@media (max-width: 899px) {
		.league-choice { flex: 1; width: auto; min-width: 0; max-width: 17rem; }
	}
</style>
