import pcCatalog from '../../static/items.json' with { type: 'json' };
import poe2Catalog from '../../static/items-poe2.json' with { type: 'json' };
import type { Realm } from './common/realm.ts';
import { createLogger } from './common/logger.ts';

const log = createLogger('item_catalog');

export type ItemDescription = {
	name?: string;
	icon?: string;
	filter_category?: string;
};

export type ItemDescriptions = Record<string, ItemDescription>;

const catalogs: Record<Realm, ItemDescriptions> = {
	pc: pcCatalog as ItemDescriptions,
	poe2: poe2Catalog as ItemDescriptions
};

const namesByRealm = new Map<Realm, Map<string, string>>();
const itemsByRealm = new Map<Realm, Map<string, ItemDescription>>();

export const loadItemDescriptions = async (realm: Realm): Promise<ItemDescriptions> => catalogs[realm];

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

const reported = new Set<string>();

const reportOnce = (event: string, message: string, realm: Realm, itemPath: string) => {
	const key = `${event}\0${realm}\0${itemPath.toLowerCase()}`;
	if (reported.has(key)) return;
	reported.add(key);
	log.error(event, message, { realm, itemPath });
};

const reportMissingItem = (realm: Realm, itemPath: string) => {
	reportOnce('item.missing', 'Item missing from catalog', realm, itemPath);
};

const reportMissingCategory = (realm: Realm, itemPath: string) => {
	reportOnce('category.missing', 'Filter category missing from catalog', realm, itemPath);
};

export const itemLabel = (names: Map<string, string>, itemPath: string, realm: Realm = 'pc'): string => {
	const key = itemPath.toLowerCase();
	if (!names.has(key)) reportMissingItem(realm, itemPath);

	const name = names.get(key);
	if (name) return name;

	const slash = itemPath.lastIndexOf('/');
	if (slash === -1) return itemPath;
	return itemPath.slice(slash + 1);
};

export const loadItemsByPath = async (realm: Realm): Promise<Map<string, ItemDescription>> => {
	const cached = itemsByRealm.get(realm);
	if (cached) return cached;

	const items = await loadItemDescriptions(realm);
	const mapped = new Map<string, ItemDescription>();
	for (const [itemPath, item] of Object.entries(items)) mapped.set(itemPath.toLowerCase(), item);

	itemsByRealm.set(realm, mapped);
	return mapped;
};

/** Catalog filter category for an item. Missing catalog entries have no category. */
export const itemFilterCategory = async (realm: Realm, itemPath: string): Promise<string | null> => {
	const items = await loadItemsByPath(realm);
	const category = items.get(itemPath.toLowerCase())?.filter_category;
	if (category) return category;
	reportMissingCategory(realm, itemPath);
	return null;
};

/** Stored trade-site icon for an item. */
export const itemIconUrl = (
	items: Map<string, ItemDescription>,
	itemPath: string,
	realm: Realm = 'pc'
): string | null => {
	const item = items.get(itemPath.toLowerCase());
	if (!item) {
		reportMissingItem(realm, itemPath);
		return null;
	}

	return item.icon ?? null;
};
