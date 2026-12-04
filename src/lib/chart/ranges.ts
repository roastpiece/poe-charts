import { activeLeagueSummaries, type LeagueSummary } from '#lib/common/leagueSummaries.ts';
import type { LeagueOption } from './types';

export const STALE_DATA_SECONDS = 24 * 3600;

export const RANGE_OPTIONS = [
	{ value: '1d', label: '1 day', hours: 24 },
	{ value: '1w', label: '1 week', hours: 168 },
	{ value: '1m', label: '1 month', hours: 24 * 30 },
	{ value: '3m', label: '3 months', hours: 24 * 90 },
	{ value: 'all', label: 'All', hours: null }
] as const;

export type RangeValue = (typeof RANGE_OPTIONS)[number]['value'];

export const BAR_SIZE_OPTIONS = [
	{ value: 1, label: '1 hour' },
	{ value: 4, label: '4 hours' },
	{ value: 8, label: '8 hours' },
	{ value: 12, label: '12 hours' },
	{ value: 24, label: '24 hours' }
] as const;

export const rangeHours = (range: RangeValue): number | null =>
	RANGE_OPTIONS.find((option) => option.value === range)?.hours ?? null;

export const defaultBarSizeHours = (value: RangeValue): number => {
	if (value === '1d' || value === '1w') return 1;
	if (value === '1m') return 4;
	return 12;
};

export const isLeagueStale = (latest: number | null, nowSeconds = Math.floor(Date.now() / 1000)): boolean => {
	if (latest == null) return true;
	return nowSeconds - latest > STALE_DATA_SECONDS;
};

const toLeagueSummary = (entry: LeagueOption): LeagueSummary => ({
	league: entry.name,
	latestTs: entry.latest,
	traded: entry.traded
});

export const listedLeagueOptions = (
	leagueOptions: LeagueOption[],
	showStaleLeagues: boolean,
	nowSeconds = Math.floor(Date.now() / 1000)
): LeagueOption[] => {
	if (showStaleLeagues) return leagueOptions;
	const byName = new Map(leagueOptions.map((entry) => [entry.name, entry]));
	return activeLeagueSummaries(leagueOptions.map(toLeagueSummary), nowSeconds).flatMap((entry) => {
		const option = byName.get(entry.league);
		return option ? [option] : [];
	});
};

export const leagueIsListed = (
	leagueOptions: LeagueOption[],
	name: string,
	showStaleLeagues: boolean,
	nowSeconds = Math.floor(Date.now() / 1000)
): boolean => listedLeagueOptions(leagueOptions, showStaleLeagues, nowSeconds).some((entry) => entry.name === name);

export const filterLeagueOptions = (
	leagueOptions: LeagueOption[],
	leagueInput: string,
	selectedLeague: string,
	showStaleLeagues: boolean
): LeagueOption[] => {
	const nowSeconds = Math.floor(Date.now() / 1000);
	const query = leagueInput.trim().toLowerCase();
	const listed = listedLeagueOptions(leagueOptions, showStaleLeagues, nowSeconds);
	const browsingCurrent = query === selectedLeague.trim().toLowerCase();
	const source =
		!query || browsingCurrent ? listed : listed.filter((entry) => entry.name.toLowerCase().includes(query));
	return source.slice(0, 100);
};

export const leagueStaleHint = (latest: number | null, nowSeconds = Math.floor(Date.now() / 1000)): string => {
	if (!isLeagueStale(latest, nowSeconds)) return '';
	if (latest == null) return 'no data';
	const ageSeconds = nowSeconds - latest;
	const days = Math.floor(ageSeconds / 86400);
	if (days >= 1) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
	const hours = Math.max(1, Math.floor(ageSeconds / 3600));
	return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
};

export const staleDataMessage = (
	leagueLatest: number | null,
	timeZone: string,
	nowSeconds = Math.floor(Date.now() / 1000)
): string => {
	if (leagueLatest == null) return '';
	const ageSeconds = nowSeconds - leagueLatest;
	if (ageSeconds <= STALE_DATA_SECONDS) return '';

	const formatted = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	}).format(new Date(leagueLatest * 1000));
	const days = Math.max(1, Math.floor(ageSeconds / 86400));
	return `Newest data is from ${formatted} (${days} ${days === 1 ? 'day' : 'days'} ago)`;
};
