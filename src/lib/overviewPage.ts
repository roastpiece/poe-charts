export type OverviewPoint = {
	time: number;
	/** Missing when this bucket has no price. The chart treats that as a gap. */
	value?: number;
};

export type OverviewPairRow = {
	rank: number;
	label: string;
	baseLabel: string;
	baseIcon: string | null;
	quoteLabel: string;
	quoteIcon: string | null;
	baseVolume: number;
	quoteVolume: number;
	divineVolume: number | null;
	points: OverviewPoint[];
	changePercent: number | null;
	href: string;
};

export type OverviewItemOption = {
	/** Metadata path stored on the market. */
	id: string;
	label: string;
};

export type OverviewPageData = {
	realm: 'pc' | 'poe2';
	leagues: string[];
	league: string;
	categories: string[];
	/** Empty when every base category is included. */
	category: string;
	sort: 'base' | 'quote' | 'divine';
	/** Metadata path of the selected item. Empty when the category view is active. */
	item: string;
	items: OverviewItemOption[];
	page: number;
	pageSize: number;
	total: number;
	/** Unix seconds of the newest tick for the selected league. */
	latestTs: number | null;
	divineIcon: string | null;
	pairs: OverviewPairRow[];
};
