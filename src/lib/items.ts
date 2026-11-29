import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_ITEMS_PATH = path.resolve('static/base_items.json');

export type ItemDescription = {
	name?: string;
	inventory_width?: number;
	inventory_height?: number;
	visual_identity?: {
		dds_file?: string;
	};
};

export type ItemDescriptions = Record<string, ItemDescription>;

let descriptions: ItemDescriptions | null = null;
let namesByPathLower: Map<string, string> | null = null;

export const loadItemDescriptions = async (): Promise<ItemDescriptions> => {
	if (descriptions) return descriptions;

	const content = await fs.readFile(BASE_ITEMS_PATH, { encoding: 'utf8' });
	descriptions = JSON.parse(content) as ItemDescriptions;
	return descriptions;
};

export const loadItemNames = async (): Promise<Map<string, string>> => {
	if (namesByPathLower) return namesByPathLower;

	const items = await loadItemDescriptions();
	const mapped = new Map<string, string>();
	for (const [itemPath, item] of Object.entries(items)) {
		if (item?.name) mapped.set(itemPath.toLowerCase(), item.name);
	}

	namesByPathLower = mapped;
	return mapped;
};

export const itemKey = (itemPath: string): string => itemPath.replaceAll('/', '_');

export const itemLabel = (names: Map<string, string>, itemPath: string): string => {
	const name = names.get(itemPath.toLowerCase());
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
	const ddsFile = item?.visual_identity?.dds_file;
	if (!ddsFile) return null;

	const file = ddsFile.replace(/\.dds$/i, '.png');
	const width = item.inventory_width && item.inventory_width > 0 ? item.inventory_width : 1;
	const height = item.inventory_height && item.inventory_height > 0 ? item.inventory_height : 1;
	return `${ICON_CDN}${file}?scale=1&w=${width}&h=${height}`;
};
