import { TickMarkType, type TickMarkFormatter } from 'lightweight-charts';
import type { CurrencyOption } from './types';

export const uniqueByKey = <T extends { key: string }>(items: T[]): T[] => {
	const seen = new Set<string>();
	const result: T[] = [];
	for (const item of items) {
		if (seen.has(item.key)) continue;
		seen.add(item.key);
		result.push(item);
	}
	return result;
};

export const formatCurrencyDisplay = (option: CurrencyOption): string => option.label;

export const optionSearchText = (option: CurrencyOption): string => {
	return `${option.label} ${option.key}`.toLowerCase();
};

export const matchOption = <T>(
	input: string,
	options: T[],
	read: (option: T) => { key: string; label: string }
): T | null => {
	const normalized = input.trim();
	if (!normalized) return null;

	const byKey = options.find((entry) => read(entry).key === normalized);
	if (byKey) return byKey;

	const bracketMatch = normalized.match(/\[([^\]]+)\]\s*$/);
	if (bracketMatch?.[1]) {
		const byBracketKey = options.find((entry) => read(entry).key === bracketMatch[1]);
		if (byBracketKey) return byBracketKey;
	}

	const byLabel = options.find((entry) => read(entry).label.toLowerCase() === normalized.toLowerCase());
	return byLabel ?? null;
};

export const resolveCurrencyKeyFromInput = (input: string, options: CurrencyOption[]): string | null =>
	matchOption(input, options, (option) => option)?.key ?? null;

export const toUtcMillis = (time: unknown): number | null => {
	if (typeof time === 'number' && Number.isFinite(time)) {
		return Math.floor(time * 1000);
	}

	if (
		time &&
		typeof time === 'object' &&
		'year' in time &&
		'month' in time &&
		'day' in time
	) {
		const year = Number((time as { year: unknown }).year);
		const month = Number((time as { month: unknown }).month);
		const day = Number((time as { day: unknown }).day);
		if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
			return Date.UTC(year, month - 1, day);
		}
	}

	return null;
};

export const createChartTimeFormatter = (timeZone: string) => {
	const formatter = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		year: '2-digit',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});

	return (time: unknown): string => {
		const millis = toUtcMillis(time);
		if (millis == null) return '';
		return formatter.format(new Date(millis));
	};
};

export const createChartTickFormatter = (timeZone: string): TickMarkFormatter => {
	const formats = [
		{ year: 'numeric' },
		{ month: 'short' },
		{ day: 'numeric' },
		{ hour: '2-digit', minute: '2-digit' },
		{ hour: '2-digit', minute: '2-digit', second: '2-digit' }
	] as const;
	const formatters = formats.map((options) => new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', ...options }));
	return (time, type) => {
		const millis = toUtcMillis(time);
		return millis == null ? null : formatters[type]?.format(millis) ?? formatters[TickMarkType.Time].format(millis);
	};
};
