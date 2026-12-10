import * as v from 'valibot';

export type OverviewPoint = {
	time: number;
	/** Missing when this bucket has no price. The chart treats that as a gap. */
	value?: number;
};

export type OverviewPairDetails = {
	fileKey: string;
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

export type OverviewPairRow = OverviewPairDetails & {
	rank: number;
	baseItem: string;
	hasAlternates: boolean;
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
	/** Unix seconds of the newest tick in the displayed leaderboard. */
	latestTs: number | null;
	snapshotRevision: string | null;
	divineIcon: string | null;
	pairs: OverviewPairRow[];
};

export const overviewInputSchema = v.object({
	realm: v.nullable(v.string()),
	league: v.nullable(v.string()),
	category: v.nullable(v.string()),
	sort: v.nullable(v.string()),
	item: v.nullable(v.string()),
	page: v.nullable(v.string())
});

export type OverviewInput = v.InferOutput<typeof overviewInputSchema>;

export const overviewSubrowsInputSchema = v.object({
	realm: v.picklist(['pc', 'poe2']),
	league: v.pipe(v.string(), v.nonEmpty()),
	category: v.string(),
	item: v.string(),
	sort: v.picklist(['base', 'quote', 'divine']),
	revision: v.pipe(v.string(), v.regex(/^[1-9][0-9]{0,18}$/)),
	baseItem: v.pipe(v.string(), v.nonEmpty())
});

export type OverviewSubrowsInput = v.InferOutput<typeof overviewSubrowsInputSchema>;

export type OverviewSubrowsResult =
	| { status: 'ok'; rows: OverviewPairDetails[] }
	| { status: 'stale' };

export const readOverviewInput = ({ searchParams }: { searchParams: Pick<URLSearchParams, 'get'> }): OverviewInput => ({
	realm: searchParams.get('realm'),
	league: searchParams.get('league'),
	category: searchParams.get('category'),
	sort: searchParams.get('sort'),
	item: searchParams.get('item'),
	page: searchParams.get('page')
});
