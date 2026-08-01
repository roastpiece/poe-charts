import { json } from '@sveltejs/kit';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';

const MARKETS_PATH = path.resolve('static/markets');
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

const decodeMarketPart = (value: string): string => value.replaceAll('_', '/');

const getFallbackName = (metadataPath: string): string => {
	const lastSlash = metadataPath.lastIndexOf('/');
	if (lastSlash === -1) return metadataPath;
	return metadataPath.slice(lastSlash + 1);
};

const toMarketOption = (marketFile: string, baseItemsByPathLower: Map<string, string>): MarketOption => {
	const separatorIndex = marketFile.indexOf('-');
	if (separatorIndex <= 0 || separatorIndex >= marketFile.length - 1) {
		return { value: marketFile, label: marketFile };
	}

	const leftPath = decodeMarketPart(marketFile.slice(0, separatorIndex));
	const rightPath = decodeMarketPart(marketFile.slice(separatorIndex + 1));

	const leftName = baseItemsByPathLower.get(leftPath.toLowerCase()) ?? getFallbackName(leftPath);
	const rightName = baseItemsByPathLower.get(rightPath.toLowerCase()) ?? getFallbackName(rightPath);

	return {
		value: marketFile,
		label: `${leftName} / ${rightName}`
	};
};

const toMarketPairOption = (
	marketFile: string,
	baseItemsByPathLower: Map<string, string>
): MarketPairOption | null => {
	const separatorIndex = marketFile.indexOf('-');
	if (separatorIndex <= 0 || separatorIndex >= marketFile.length - 1) return null;

	const leftKey = marketFile.slice(0, separatorIndex);
	const rightKey = marketFile.slice(separatorIndex + 1);

	const leftPath = decodeMarketPart(leftKey);
	const rightPath = decodeMarketPart(rightKey);

	const leftName = baseItemsByPathLower.get(leftPath.toLowerCase()) ?? getFallbackName(leftPath);
	const rightName = baseItemsByPathLower.get(rightPath.toLowerCase()) ?? getFallbackName(rightPath);

	return {
		value: marketFile,
		label: `${leftName} / ${rightName}`,
		base: {
			key: leftKey,
			path: leftPath,
			label: leftName
		},
		quote: {
			key: rightKey,
			path: rightPath,
			label: rightName
		}
	};
};

const isDirectory = async (targetPath: string): Promise<boolean> => {
	try {
		const stat = await fs.stat(targetPath);
		return stat.isDirectory();
	} catch {
		return false;
	}
};

export const GET: RequestHandler = async ({ url }) => {
	const entries = await fs.readdir(MARKETS_PATH, { withFileTypes: true });
	const leagues = entries
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.sort((a, b) => a.localeCompare(b));

	const requestedLeague = url.searchParams.get('league') ?? 'Standard';
	const activeLeague = leagues.includes(requestedLeague)
		? requestedLeague
		: leagues.includes('Standard')
			? 'Standard'
			: (leagues[0] ?? '');

	if (!activeLeague) {
		return json({ leagues: [], league: '', marketFiles: [] });
	}

	const leaguePath = path.resolve(MARKETS_PATH, activeLeague);
	const validLeaguePath = path.relative(MARKETS_PATH, leaguePath);
	if (validLeaguePath.startsWith('..') || path.isAbsolute(validLeaguePath) || !(await isDirectory(leaguePath))) {
		return json({ error: 'Invalid league.' }, { status: 400 });
	}

	const marketEntries = await fs.readdir(leaguePath, { withFileTypes: true });
	const marketFiles = marketEntries
		.filter((entry) => entry.isFile())
		.map((entry) => entry.name)
		.sort((a, b) => a.localeCompare(b));
	const baseItemsByPathLower = await getBaseItemsByPathLower();
	const marketOptions = marketFiles.map((marketFile) => toMarketOption(marketFile, baseItemsByPathLower));
	const marketPairs = marketFiles
		.map((marketFile) => toMarketPairOption(marketFile, baseItemsByPathLower))
		.filter((entry): entry is MarketPairOption => entry !== null)
		.sort((a, b) => a.label.localeCompare(b.label));

	return json({
		leagues,
		league: activeLeague,
		marketFiles,
		marketOptions,
		marketPairs
	});
};
