export type OverviewPoint = {
	time: number;
	value: number;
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

export type OverviewPageData = {
	leagues: string[];
	league: string;
	categories: string[];
	category: string;
	quoteCategory: string;
	sort: 'base' | 'quote' | 'divine';
	pairs: OverviewPairRow[];
};
