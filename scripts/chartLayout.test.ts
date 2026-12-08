import { expect, test } from 'bun:test';
import {
	changeTechnicalType, configureMarket, configureTechnical, technicalDefinitions
} from '../src/lib/chart/indicatorSettings';
import { calculateBollingerBandsPoints } from '../src/lib/chart/indicators';
import {
	CHART_LAYOUT_STORAGE_KEY, emptyChartLayout, loadChartLayout, loadPairDrawings, saveChartLayout, savePairDrawings
} from '../src/lib/chart/persistence';
import type { SourceBar } from '../src/lib/chart/types';

function memoryStorage(): Storage {
	const entries = new Map<string, string>();
	return {
		get length() { return entries.size; },
		clear: () => entries.clear(),
		getItem: (key) => entries.get(key) ?? null,
		key: (index) => [...entries.keys()][index] ?? null,
		removeItem: (key) => { entries.delete(key); },
		setItem: (key, value) => { entries.set(key, value); }
	};
}

test('the chart layout is shared while drawings remain pair-specific', () => {
	const storage = memoryStorage();
	storage.setItem('poe-charts:pair-indicators:pc:League:base:quote', '[{}]');
	expect(loadChartLayout(storage)).toEqual(emptyChartLayout());

	const layout = {
		technical: [configureTechnical(1, 'momentum', { hidden: true, color: '#112233' })],
		market: [configureMarket(1, 'stock-activity', { compareVolume: true, secondaryColor: '#445566' })],
		paneSizes: { price: 7, volume: 2, 'technical:1': 1.5, 'market:1': 0.5 }
	};
	saveChartLayout(storage, layout);
	savePairDrawings(storage, 'pc', 'League', 'base', 'quote', '[{"id":"drawing"}]');
	expect(loadPairDrawings(storage, 'pc', 'League', 'base', 'other')).toBeNull();
	expect(loadPairDrawings(storage, 'pc', 'League', 'base', 'quote')).toBe('[{"id":"drawing"}]');
	expect(loadChartLayout(storage)).toEqual(layout);
});

test('a malformed layout falls back to valid indicator settings and pane sizes', () => {
	const storage = memoryStorage();
	storage.setItem(CHART_LAYOUT_STORAGE_KEY, '{');
	expect(loadChartLayout(storage)).toEqual(emptyChartLayout());
	storage.setItem(CHART_LAYOUT_STORAGE_KEY, JSON.stringify({
		technical: [
			{ id: 1, type: 'bollinger-bands', source: 'missing', multiplier: 99, color: 'bad color' },
			{ id: 1, type: 'momentum' },
			{ id: 2, type: 'unknown' }
		],
		paneSizes: { price: -1, volume: 0.75, 'technical:2': 2 }
	}));
	const layout = loadChartLayout(storage);
	expect(layout.technical).toEqual([configureTechnical(1, 'bollinger-bands', { multiplier: 10 })]);
	expect(layout.paneSizes).toEqual({ volume: 0.75 });
});

test('technical indicator placement defaults follow its type and remain editable', () => {
	const overlays = Object.entries(technicalDefinitions)
		.filter(([, definition]) => definition.placement === 'overlay').map(([type]) => type);
	expect(overlays).toEqual(['average-price', 'bollinger-bands', 'median-price', 'simple-moving-average', 'weighted-close']);
	const momentum = configureTechnical(1, 'momentum', { placement: 'overlay', length: 5, source: 'high', hidden: true });
	expect(momentum.placement).toBe('overlay');
	expect(changeTechnicalType(momentum, 'percent-change')).toMatchObject({
		id: 1, placement: 'pane', length: 5, source: 'high', hidden: true
	});
	expect(changeTechnicalType(configureTechnical(1, 'average-price'), 'momentum').length).toBe(20);
});

test('Bollinger Bands use the configured deviation multiplier', () => {
	const bars: SourceBar[] = [1, 3].map((close, index) => ({
		time: index as SourceBar['time'], close, high: close, low: close, open: close, volume: 0
	}));
	const config = configureTechnical(1, 'bollinger-bands', { length: 2 });
	const defaults = calculateBollingerBandsPoints(bars, config);
	const custom = calculateBollingerBandsPoints(bars, { ...config, multiplier: 1.5 });
	expect([defaults.lower[0].value, defaults.middle[0].value, defaults.upper[0].value]).toEqual([0, 2, 4]);
	expect([custom.lower[0].value, custom.middle[0].value, custom.upper[0].value]).toEqual([0.5, 2, 3.5]);
});
