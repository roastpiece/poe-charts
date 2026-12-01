import fs from 'node:fs/promises';
import path from 'node:path';
import type { Realm } from './common/realm.ts';

const ITEM_FILES: Record<Realm, string> = {
	pc: path.resolve('static/items.json'),
	poe2: path.resolve('static/items-poe2.json')
};

export type ItemDescription = {
	name?: string;
	dds?: string;
};

export type ItemDescriptions = Record<string, ItemDescription>;

const descriptionsByRealm = new Map<Realm, ItemDescriptions>();
const namesByRealm = new Map<Realm, Map<string, string>>();
const itemsByRealm = new Map<Realm, Map<string, ItemDescription>>();

export const loadItemDescriptions = async (realm: Realm): Promise<ItemDescriptions> => {
	const cached = descriptionsByRealm.get(realm);
	if (cached) return cached;

	const content = await fs.readFile(ITEM_FILES[realm], { encoding: 'utf8' });
	const parsed = JSON.parse(content) as ItemDescriptions;
	descriptionsByRealm.set(realm, parsed);
	return parsed;
};

export const loadItemNames = async (realm: Realm): Promise<Map<string, string>> => {
	const cached = namesByRealm.get(realm);
	if (cached) return cached;

	const items = await loadItemDescriptions(realm);
	const mapped = new Map<string, string>();
	for (const [itemPath, item] of Object.entries(items)) mapped.set(itemPath.toLowerCase(), item?.name ?? '');

	namesByRealm.set(realm, mapped);
	return mapped;
};

export const itemKey = (itemPath: string): string => itemPath.replaceAll('/', '_');

const warnedMissing = new Set<string>();

const warnMissingItem = (realm: Realm, itemPath: string) => {
	const key = `${realm}\0${itemPath.toLowerCase()}`;
	if (warnedMissing.has(key)) return;
	warnedMissing.add(key);
	console.warn(`Item not found in ${realm} item catalog: ${itemPath}`);
};

export const itemLabel = (names: Map<string, string>, itemPath: string, realm: Realm = 'pc'): string => {
	const key = itemPath.toLowerCase();
	if (!names.has(key)) warnMissingItem(realm, itemPath);

	const name = names.get(key);
	if (name) return name;

	const slash = itemPath.lastIndexOf('/');
	if (slash === -1) return itemPath;
	return itemPath.slice(slash + 1);
};

const ICON_CDN = 'https://web.poecdn.com/image/';

export const loadItemsByPath = async (realm: Realm): Promise<Map<string, ItemDescription>> => {
	const cached = itemsByRealm.get(realm);
	if (cached) return cached;

	const items = await loadItemDescriptions(realm);
	const mapped = new Map<string, ItemDescription>();
	for (const [itemPath, item] of Object.entries(items)) mapped.set(itemPath.toLowerCase(), item);

	itemsByRealm.set(realm, mapped);
	return mapped;
};

/** PoE CDN render of an item's inventory icon, using its grid size. */
export const itemIconUrl = (
	items: Map<string, ItemDescription>,
	itemPath: string,
	realm: Realm = 'pc'
): string | null => {
	const item = items.get(itemPath.toLowerCase());
	if (!item) {
		warnMissingItem(realm, itemPath);
		return null;
	}

	const ddsFile = item.dds;
	if (!ddsFile) return null;

	const file = ddsFile.replace(/\.dds$/i, '.png');
	return `${ICON_CDN}${file}?scale=1`;
};
