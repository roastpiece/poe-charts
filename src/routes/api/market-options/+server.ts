import { json } from '@sveltejs/kit';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import { listLeagues, listMarkets, pickDefaultLeague } from '$lib/db/markets';

const BASE_ITEMS_PATH = path.resolve('static/base_items.json');

type BaseItemEntry = {
	name?: string;
};

type MarketOption = {
	value: string;
	label: string;
};

type CurrencyOption = {
	key: string;
	path: string;
	label: string;
};

type MarketPairOption = {
	value: string;
	label: string;
	base: CurrencyOption;
	quote: CurrencyOption;
};

let baseItemsByPathLowerCache: Map<string, string> | null = null;

const getBaseItemsByPathLower = async (): Promise<Map<string, string>> => {
	if (baseItemsByPathLowerCache) return baseItemsByPathLowerCache;

	try {
		const content = await fs.readFile(BASE_ITEMS_PATH, { encoding: 'utf8' });
		const parsed = JSON.parse(content) as Record<string, BaseItemEntry>;
		const mapped = new Map<string, string>();

		for (const [itemPath, item] of Object.entries(parsed)) {
			if (item?.name) mapped.set(itemPath.toLowerCase(), item.name);
		}

		baseItemsByPathLowerCache = mapped;
		return mapped;
	} catch {
		baseItemsByPathLowerCache = new Map();
		return baseItemsByPathLowerCache;
	}
};

const getFallbackName = (metadataPath: string): string => {
	const lastSlash = metadataPath.lastIndexOf('/');
	if (lastSlash === -1) return metadataPath;
	return metadataPath.slice(lastSlash + 1);
};

const itemKey = (metadataPath: string): string => metadataPath.replaceAll('/', '_');

const toMarketOption = (
	fileKey: string,
	basePath: string,
	quotePath: string,
	baseItemsByPathLower: Map<string, string>
): MarketOption => {
	const leftName = baseItemsByPathLower.get(basePath.toLowerCase()) ?? getFallbackName(basePath);
	const rightName = baseItemsByPathLower.get(quotePath.toLowerCase()) ?? getFallbackName(quotePath);
	return {
		value: fileKey,
		label: `${leftName} / ${rightName}`
	};
};

const toMarketPairOption = (
	fileKey: string,
	basePath: string,
	quotePath: string,
	baseItemsByPathLower: Map<string, string>
): MarketPairOption => {
	const leftName = baseItemsByPathLower.get(basePath.toLowerCase()) ?? getFallbackName(basePath);
	const rightName = baseItemsByPathLower.get(quotePath.toLowerCase()) ?? getFallbackName(quotePath);

	return {
		value: fileKey,
		label: `${leftName} / ${rightName}`,
		base: {
			key: itemKey(basePath),
			path: basePath,
			label: leftName
		},
		quote: {
			key: itemKey(quotePath),
			path: quotePath,
			label: rightName
		}
	};
};

export const GET: RequestHandler = async ({ url }) => {
	const leagueSummaries = await listLeagues();
	const leagues = leagueSummaries.map((entry) => ({
		name: entry.league,
		latest: entry.latestTs
	}));

	const requestedLeague = url.searchParams.get('league');
	const activeLeague =
		requestedLeague && leagues.some((entry) => entry.name === requestedLeague)
			? requestedLeague
			: pickDefaultLeague(leagueSummaries);

	if (!activeLeague) {
		return json({ leagues: [], league: '', latest: null, marketFiles: [] });
	}

	const latest = leagueSummaries.find((entry) => entry.league === activeLeague)?.latestTs ?? null;

	const markets = await listMarkets(activeLeague);
	const baseItemsByPathLower = await getBaseItemsByPathLower();
	const marketFiles = markets.map((market) => market.fileKey);
	const marketOptions = markets.map((market) =>
		toMarketOption(market.fileKey, market.baseItem, market.quoteItem, baseItemsByPathLower)
	);
	const marketPairs = markets
		.map((market) => toMarketPairOption(market.fileKey, market.baseItem, market.quoteItem, baseItemsByPathLower))
		.sort((a, b) => a.label.localeCompare(b.label));

	return json({
		leagues,
		league: activeLeague,
		latest,
		marketFiles,
		marketOptions,
		marketPairs
	});
};
