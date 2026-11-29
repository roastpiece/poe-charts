import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_ITEMS_PATH = path.resolve('static/base_items.json');

export type ItemDescription = {
	name?: string;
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
