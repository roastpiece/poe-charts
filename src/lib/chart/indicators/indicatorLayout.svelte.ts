import {
	changeTechnicalType, configureMarket, configureTechnical, indicatorKey, type ChartIndicator, type SettingValue
} from '#lib/chart/indicatorSettings.ts';
import { emptyChartLayout, loadChartLayout, saveChartLayout, type ChartLayout } from '#lib/chart/persistence.ts';
import type { IndicatorType, MarketIndicatorType } from '#lib/chart/types.ts';

export function createIndicatorLayout() {
	let chartLayout = $state.raw<ChartLayout>(emptyChartLayout());
	let settingsIndicatorKey = $state<string | null>(null);
	const settingsIndicator = $derived(
		[...chartLayout.technical, ...chartLayout.market].find((indicator) => indicatorKey(indicator) === settingsIndicatorKey)
	);
	const saveLayout = (layout: ChartLayout) => {
		chartLayout = layout;
		saveChartLayout(window.localStorage, layout);
	};


	const nextIndicatorId = (entries: ChartIndicator[]) =>
		entries.reduce((largest, { id }) => Math.max(largest, id), 0) + 1;

	const addIndicator = (type: IndicatorType) => {
		const technical = chartLayout.technical;
		saveLayout({ ...chartLayout, technical: [...technical, configureTechnical(nextIndicatorId(technical), type)] });
	};

	const addMarketIndicator = (type: MarketIndicatorType) => {
		const market = chartLayout.market;
		saveLayout({ ...chartLayout, market: [...market, configureMarket(nextIndicatorId(market), type)] });
	};

	const configureIndicator = (indicator: ChartIndicator) => { settingsIndicatorKey = indicatorKey(indicator); };

	const patchIndicator = (indicator: ChartIndicator, patch: Record<string, unknown>) => {
		if ('placement' in indicator) {
			const technical = chartLayout.technical.map((entry) => entry.id === indicator.id
				? configureTechnical(entry.id, entry.type, { ...entry, ...patch }) : entry);
			saveLayout({ ...chartLayout, technical });
		} else {
			const market = chartLayout.market.map((entry) => entry.id === indicator.id
				? configureMarket(entry.id, entry.type, { ...entry, ...patch }) : entry);
			saveLayout({ ...chartLayout, market });
		}
	};

	const toggleIndicator = (indicator: ChartIndicator) => patchIndicator(indicator, { hidden: !indicator.hidden });

	const removeIndicator = (indicator: ChartIndicator) => {
		const key = indicatorKey(indicator);
		const paneSizes = { ...chartLayout.paneSizes };
		delete paneSizes[key];
		if (settingsIndicatorKey === key) settingsIndicatorKey = null;
		if ('placement' in indicator) {
			saveLayout({ ...chartLayout, paneSizes, technical: chartLayout.technical.filter(({ id }) => id !== indicator.id) });
		} else {
			saveLayout({ ...chartLayout, paneSizes, market: chartLayout.market.filter(({ id }) => id !== indicator.id) });
		}
	};

	const updateIndicatorSetting = (key: string, value: SettingValue) => {
		if (settingsIndicator) patchIndicator(settingsIndicator, { [key]: value });
	};

	const updateIndicatorType = (type: IndicatorType) => {
		const indicator = settingsIndicator;
		if (!indicator || !('placement' in indicator)) return;
		const technical = chartLayout.technical.map((entry) => entry.id === indicator.id
			? changeTechnicalType(entry, type) : entry);
		saveLayout({ ...chartLayout, technical });
	};

	return {
		get layout() { return chartLayout; },
		get settings() { return settingsIndicator; },
		restore() { chartLayout = loadChartLayout(window.localStorage); },
		resizePanes(paneSizes: ChartLayout['paneSizes']) { saveLayout({ ...chartLayout, paneSizes }); },
		closeSettings() { settingsIndicatorKey = null; },
		addTechnical: addIndicator,
		addMarket: addMarketIndicator,
		configure: configureIndicator,
		toggle: toggleIndicator,
		remove: removeIndicator,
		updateSetting: updateIndicatorSetting,
		updateType: updateIndicatorType
	};
}
