import { INDICATOR_COLORS, INDICATOR_SOURCES } from './constants';
import type { IndicatorConfig, IndicatorPlacement, IndicatorType, MarketIndicatorConfig, MarketIndicatorType } from './types';

export type ChartIndicator = IndicatorConfig | MarketIndicatorConfig;
export type SettingValue = string | number | boolean;
type SettingKey = keyof IndicatorConfig | keyof MarketIndicatorConfig;
type Option = { value: string; label: string };
type Field = { key: SettingKey; label: string; when?: (indicator: ChartIndicator) => boolean };

export type IndicatorField = Field & (
	| { input: 'select'; options: readonly Option[]; fallback: string }
	| { input: 'number'; min: number; max: number; step: number; fallback: number }
	| { input: 'color'; fallback: string | ((id: number) => string) }
	| { input: 'checkbox'; fallback: boolean }
);

type Definition = { label: string; placement: IndicatorPlacement; fields: IndicatorField[] };

export const DEFAULT_BOLLINGER_MULTIPLIER = 2;
const select = (key: SettingKey, label: string, options: readonly Option[], fallback: string): Extract<IndicatorField, { input: 'select' }> =>
	({ key, label, input: 'select', options, fallback });
const number = (key: SettingKey, label: string, min: number, max: number, fallback: number, step = 1): Extract<IndicatorField, { input: 'number' }> =>
	({ key, label, input: 'number', min, max, fallback, step });
const color = (key: SettingKey, label: string, fallback: string | ((id: number) => string)): IndicatorField =>
	({ key, label, input: 'color', fallback });

const placement = select('placement', 'Placement', [
	{ value: 'overlay', label: 'Overlay' }, { value: 'pane', label: 'Pane' }
], 'overlay');
const source = select('source', 'Source', INDICATOR_SOURCES, 'close');
const compare = select('compareSource', 'Compare', INDICATOR_SOURCES, 'volume');
const length = number('length', 'Length', 1, 500, 20);
const lineColor = color('color', 'Color', (id) => INDICATOR_COLORS[(id - 1) % INDICATOR_COLORS.length]);
const technical = (label: string, location: IndicatorPlacement, fields: IndicatorField[], colors = [lineColor]): Definition => ({
	label,
	placement: location,
	fields: [{ ...placement, fallback: location }, ...fields, ...colors]
});

export const technicalDefinitions: Record<IndicatorType, Definition> = {
	'average-price': technical('Average Price', 'overlay', []),
	'bollinger-bands': technical('Bollinger Bands', 'overlay', [
		source, length, number('multiplier', 'Deviation multiplier', 0.1, 10, DEFAULT_BOLLINGER_MULTIPLIER, 0.1)
	], [
		color('color', 'Middle band', '#e2e8f0'), color('upperColor', 'Upper band', '#e2e8f0'),
		color('lowerColor', 'Lower band', '#94a3b8')
	]),
	correlation: technical('Correlation', 'pane', [source, compare, { ...length, min: 2 }]),
	'median-price': technical('Median Price', 'overlay', []),
	momentum: technical('Momentum', 'pane', [source, length]),
	'simple-moving-average': technical('Simple Moving Average', 'overlay', [source, length]),
	'percent-change': technical('Percent Change', 'pane', [source, length]),
	product: technical('Product', 'pane', [source, compare]),
	ratio: technical('Ratio', 'pane', [source, compare]),
	spread: technical('Spread', 'pane', [source, compare]),
	sum: technical('Sum', 'pane', [source, compare]),
	'weighted-close': technical('Weighted Close', 'overlay', [])
};

export const INDICATOR_TYPES = (Object.keys(technicalDefinitions) as IndicatorType[]).map((value) => ({
	value,
	label: technicalDefinitions[value].label
}));

const currency = select('currency', 'Currency', [
	{ value: 'base', label: 'Base' }, { value: 'quote', label: 'Quote' }, { value: 'both', label: 'Both' }
], 'base');
const smoothing = select('smoothing', 'Smoothing', [
	{ value: 'none', label: 'None' }, { value: 'rolling-median', label: 'Rolling median' }
], 'none');
const normalization = select('normalization', 'Normalization', [
	{ value: 'raw', label: 'Pair-relative level' }, { value: 'rolling-z-score', label: 'Robust rolling z-score' }
], 'raw');
const windowLength: IndicatorField = {
	...number('length', 'Window', 2, 500, 24),
	when: (indicator) => 'currency' in indicator && (
		indicator.smoothing !== 'none' || indicator.normalization !== 'raw' || indicator.compareVolume
	)
};
const market = (label: string, fields: IndicatorField[]): Definition => ({ label, placement: 'pane', fields });
const marketColor = color('color', 'Color', '#22d3ee');
const marketDefinitions: Record<MarketIndicatorType, Definition> = {
	'stock-range': market('Stock Range', [
		currency,
		{ ...color('baseColor', 'Base color', '#e0f2fe'), when: (entry) => 'currency' in entry && entry.currency !== 'quote' },
		{ ...color('quoteColor', 'Quote color', '#ede9fe'), when: (entry) => 'currency' in entry && entry.currency !== 'base' }
	]),
	'stock-activity': market('Stock Activity', [
		currency, smoothing, { key: 'compareVolume', label: 'Normalized volume', input: 'checkbox', fallback: false },
		windowLength, marketColor,
		{ ...color('secondaryColor', 'Normalized volume color', '#f59e0b'), when: (entry) => 'compareVolume' in entry && entry.compareVolume }
	]),
	'depth-index': market('Depth Index', [normalization, smoothing, windowLength, marketColor]),
	turnover: market('Turnover', [currency, smoothing, windowLength, marketColor]),
	'stock-imbalance': market('Stock Imbalance (experimental)', [smoothing, windowLength, color('color', 'Color', '#f472b6')])
};

export const indicatorKey = (indicator: ChartIndicator) =>
	`${'placement' in indicator ? 'technical' : 'market'}:${indicator.id}`;

export const indicatorLabel = (indicator: ChartIndicator) =>
	'placement' in indicator ? technicalDefinitions[indicator.type].label : marketDefinitions[indicator.type].label;

export const indicatorFields = (indicator: ChartIndicator): IndicatorField[] =>
	('placement' in indicator ? technicalDefinitions[indicator.type] : marketDefinitions[indicator.type]).fields;

export const isMarketIndicatorType = (type: unknown): type is MarketIndicatorType =>
	typeof type === 'string' && Object.hasOwn(marketDefinitions, type);

export const isTechnicalIndicatorType = (type: unknown): type is IndicatorType =>
	typeof type === 'string' && Object.hasOwn(technicalDefinitions, type);

export function settingValue(indicator: ChartIndicator, field: IndicatorField): SettingValue {
	const value = (indicator as unknown as Record<string, unknown>)[field.key];
	if (field.input === 'checkbox') return typeof value === 'boolean' ? value : field.fallback;
	if (field.input === 'color') {
		if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return value;
		return typeof field.fallback === 'function' ? field.fallback(indicator.id) : field.fallback;
	}
	if (field.input === 'select') return field.options.find((option) => option.value === value)?.value ?? field.fallback;
	if (typeof value !== 'number' || !Number.isFinite(value)) return field.fallback;
	const clamped = Math.min(field.max, Math.max(field.min, value));
	return field.step === 1 ? Math.floor(clamped) : Number(clamped.toFixed(1));
}

function applyFields<T extends ChartIndicator>(indicator: T): T {
	return {
		...indicator,
		...Object.fromEntries(indicatorFields(indicator).map((field) => [field.key, settingValue(indicator, field)]))
	};
}

export function configureTechnical(id: number, type: IndicatorType, values: Record<string, unknown> = {}): IndicatorConfig {
	const { placement, fields } = technicalDefinitions[type];
	const settings = Object.fromEntries(fields.map(({ key }) => [key, values[key]]));
	return applyFields({
		source: 'close', compareSource: 'volume', length: 1,
		...settings, placement: (settings.placement ?? placement) as IndicatorPlacement, id, type, hidden: values.hidden === true
	});
}

export function configureMarket(id: number, type: MarketIndicatorType, values: Record<string, unknown> = {}): MarketIndicatorConfig {
	const settings = Object.fromEntries(marketDefinitions[type].fields.map(({ key }) => [key, values[key]]));
	return applyFields({
		currency: 'both', normalization: 'raw', smoothing: 'none', length: 24, compareVolume: false,
		...settings, id, type, hidden: values.hidden === true
	});
}

export function changeTechnicalType(indicator: IndicatorConfig, type: IndicatorType): IndicatorConfig {
	if (indicator.type === type) return indicator;
	const values = Object.fromEntries(indicatorFields(indicator)
		.filter(({ key }) => key !== 'placement')
		.map((field) => [field.key, settingValue(indicator, field)]));
	return configureTechnical(indicator.id, type, { ...values, hidden: indicator.hidden });
}
