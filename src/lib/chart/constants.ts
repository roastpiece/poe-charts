import type { IndicatorSource } from './types';

export const INDICATOR_SOURCES: Array<{ value: IndicatorSource; label: string }> = [
	{ value: 'close', label: 'Close' },
	{ value: 'open', label: 'Open' },
	{ value: 'high', label: 'High' },
	{ value: 'low', label: 'Low' },
	{ value: 'volume', label: 'Volume' }
];

export const INDICATOR_COLORS = [
	'#f59e0b',
	'#f97316',
	'#10b981',
	'#22d3ee',
	'#60a5fa',
	'#a78bfa',
	'#f43f5e',
	'#84cc16',
	'#eab308',
	'#14b8a6'
];

export const createTimeZoneOptions = (browserTimeZone: string): string[] => {
	return Array.from(
		new Set([
			'UTC',
			browserTimeZone,
			'America/New_York',
			'America/Chicago',
			'America/Los_Angeles',
			'Europe/London',
			'Europe/Berlin',
			'Asia/Tokyo',
			'Australia/Sydney'
		])
	);
};
