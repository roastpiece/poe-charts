import type { Realm } from '#lib/common/realm.ts';
import type { UTCTimestamp } from 'lightweight-charts';
import type { MarketSeriesEntry, MarketValues } from '#lib/common/interfaces.ts';

export type { MarketSeriesEntry, MarketValues };

export type CandlePoint = {
	time: UTCTimestamp;
	open: number;
	high: number;
	low: number;
	close: number;
};

export type VolumePoint = {
	time: UTCTimestamp;
	value: number;
	color?: string;
};

export type StockInterval = {
	low: number;
	high: number;
	midpoint: number;
};

export type StockBar = {
	time: UTCTimestamp;
	base: StockInterval | null;
	quote: StockInterval | null;
	baseVolume: number | null;
	quoteVolume: number | null;
	price: number | null;
};

export type ChartMode = 'synthetic-candles' | 'midpoint-range' | 'raw-range-candles';

export type MarketIndicatorType =
	| 'stock-range'
	| 'stock-activity'
	| 'depth-index'
	| 'turnover'
	| 'stock-imbalance';

export type MarketIndicatorCurrency = 'base' | 'quote' | 'both';
export type MarketIndicatorNormalization = 'raw' | 'rolling-z-score';
export type MarketIndicatorSmoothing = 'none' | 'rolling-median';

export type MarketIndicatorConfig = {
	id: number;
	type: MarketIndicatorType;
	currency: MarketIndicatorCurrency;
	normalization: MarketIndicatorNormalization;
	smoothing: MarketIndicatorSmoothing;
	length: number;
	compareVolume: boolean;
	hidden?: boolean;
	color?: string;
	secondaryColor?: string;
	baseColor?: string;
	quoteColor?: string;
};

export type IndicatorType =
	| 'average-price'
	| 'bollinger-bands'
	| 'correlation'
	| 'median-price'
	| 'momentum'
	| 'simple-moving-average'
	| 'percent-change'
	| 'product'
	| 'ratio'
	| 'spread'
	| 'sum'
	| 'weighted-close';

export type IndicatorPlacement = 'overlay' | 'pane';

export type IndicatorSource = 'open' | 'high' | 'low' | 'close' | 'volume';

export type IndicatorConfig = {
	id: number;
	type: IndicatorType;
	placement: IndicatorPlacement;
	source: IndicatorSource;
	compareSource: IndicatorSource;
	length: number;
	hidden?: boolean;
	color?: string;
	upperColor?: string;
	lowerColor?: string;
	multiplier?: number;
};

export type SourceBar = {
	time: UTCTimestamp;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
};

export type MarketSeries = {
	realm: Realm;
	league: string;
	marketId: string;
	marketFile: string;
	marketPair: [string, string];
	start: number;
	end: number;
	data: MarketSeriesEntry[];
};

export type LeagueOption = {
	name: string;
	latest: number | null;
	traded: boolean;
};

export type MarketOptions = {
	leagues: LeagueOption[];
	league: string;
	latest: number | null;
	marketPairs: MarketPairOption[];
};

export type CurrencyOption = {
	icon?: string | null;
	key: string;
	path: string;
	label: string;
};

export type MarketPairOption = {
	value: string;
	label: string;
	base: CurrencyOption;
	quote: CurrencyOption;
};

export type PairBookmark = {
	baseKey: string;
	quoteKey: string;
};

export type BaseSearchOption = {
	option: CurrencyOption;
	reverseQuoteLabel?: string;
};

export type QuoteSearchOption = {
	option: CurrencyOption;
	reverseMatch?: boolean;
};

export type PairHistory = {
	league: string;
	file: string;
	first: number;
	last: number;
	displayedBase: string;
};
