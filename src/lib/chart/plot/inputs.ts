import type { Realm } from '#lib/common/realm.ts';
import type { CandlePoint, StockBar, VolumePoint } from '#lib/chart/types.ts';

export type PlotSeries = {
	candles: CandlePoint[];
	volumes: VolumePoint[];
	stocks: StockBar[];
	fitContent: boolean;
	preservePriceRange: boolean;
	followLatest?: boolean;
	title?: string;
};

export type PlotComparison = {
	name: string;
	hue: number;
	candles: CandlePoint[];
	volumes: VolumePoint[];
};

export type PlotPair = { realm: Realm; league: string; base: string; quote: string };
export type VisibleRange = { start: number; end: number; panningRight: boolean; atRightEdge: boolean };
