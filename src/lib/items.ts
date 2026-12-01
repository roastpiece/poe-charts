import fs from 'node:fs/promises';
import path from 'node:path';

const ITEMS_PATH = path.resolve('static/items.json');

export type ItemDescription = {
	name?: string;
	dds?: string;
};

export type ItemDescriptions = Record<string, ItemDescription>;

let descriptions: ItemDescriptions | null = null;
let namesByPathLower: Map<string, string> | null = null;

export const loadItemDescriptions = async (): Promise<ItemDescriptions> => {
	if (descriptions) return descriptions;

	const content = await fs.readFile(ITEMS_PATH, { encoding: 'utf8' });
	descriptions = JSON.parse(content) as ItemDescriptions;
	return descriptions;
};

export const loadItemNames = async (): Promise<Map<string, string>> => {
	if (namesByPathLower) return namesByPathLower;

	const items = await loadItemDescriptions();
	const mapped = new Map<string, string>();
	for (const [itemPath, item] of Object.entries(items)) mapped.set(itemPath.toLowerCase(), item?.name ?? '');

	namesByPathLower = mapped;
	return mapped;
};

export const itemKey = (itemPath: string): string => itemPath.replaceAll('/', '_');

const warnedMissing = new Set<string>();

const warnMissingItem = (itemPath: string) => {
	const key = itemPath.toLowerCase();
	if (warnedMissing.has(key)) return;
	warnedMissing.add(key);
	console.warn(`Item not found in items.json: ${itemPath}`);
};

export const itemLabel = (names: Map<string, string>, itemPath: string): string => {
	const key = itemPath.toLowerCase();
	if (!names.has(key)) warnMissingItem(itemPath);

	const name = names.get(key);
	if (name) return name;

	const slash = itemPath.lastIndexOf('/');
	if (slash === -1) return itemPath;
	return itemPath.slice(slash + 1);
};

const ICON_CDN = 'https://web.poecdn.com/image/';

let itemsByPathLower: Map<string, ItemDescription> | null = null;

export const loadItemsByPath = async (): Promise<Map<string, ItemDescription>> => {
	if (itemsByPathLower) return itemsByPathLower;

	const items = await loadItemDescriptions();
	const mapped = new Map<string, ItemDescription>();
	for (const [itemPath, item] of Object.entries(items)) mapped.set(itemPath.toLowerCase(), item);

	itemsByPathLower = mapped;
	return mapped;
};

/** PoE CDN render of an item's inventory icon, using its grid size. */
export const itemIconUrl = (items: Map<string, ItemDescription>, itemPath: string): string | null => {
	const item = items.get(itemPath.toLowerCase());
	if (!item) {
		warnMissingItem(itemPath);
		return null;
	}

	const ddsFile = item.dds;
	if (!ddsFile) return null;

	const file = ddsFile.replace(/\.dds$/i, '.png');
	return `${ICON_CDN}${file}?scale=1`;
};
