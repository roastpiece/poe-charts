import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { createLogger } from '../src/lib/common/logger.ts';
import type { Realm } from '../src/lib/common/realm.ts';
import { classifyPoe1Item, isPoe1FossilOutcome, type Poe1FilterCategory } from './poe1FilterCategory.ts';
import { classifyPoe2Item, isPoe2CatalogArtifact, type Poe2FilterCategory } from './poe2FilterCategory.ts';
import { runCommand } from './runCommand.ts';

const log = createLogger('compress_items');

const SOURCE_PATH = path.resolve('data/base_items.json');
const OUTPUT_PATH = path.resolve('static/items.json');
const POE2_SOURCE_PATH = path.resolve('data/poe2_base_items.json');
const POE2_OUTPUT_PATH = path.resolve('static/items-poe2.json');
const POE2_URL = 'https://repoe-fork.github.io/poe2/base_items.min.json';
const REPOE_ICON_URLS: Record<Realm, string> = {
	pc: 'https://repoe-fork.github.io/Art/2DItems/',
	poe2: 'https://repoe-fork.github.io/poe2/Art/2DItems/'
};
const ICON_DOWNLOAD_CONCURRENCY = 8;
const CDN_ORIGIN = 'https://web.poecdn.com';
const TRADE_STATIC_URLS: Record<Realm, string> = {
	pc: 'https://www.pathofexile.com/api/trade/data/static',
	poe2: 'https://www.pathofexile.com/api/trade2/data/static'
};
const ICON_PARAM_KEYS = new Set(['f', 'scale', 'w', 'h', 'realm']);

const BLACKLISTED_CLASSES = new Set([
	'AbyssJewel',
	'Active Skill Gem',
	'Amulet',
	'AnimalCharm',
	'ArchnemesisMod',
	'AtlasRelic',
	'AtlasUpgradeItem',
	'Belt',
	'Body Armour',
	'Boots',
	'Bow',
	'BrequelFruit',
	'Claw',
	'CocoonedItem',
	'Dagger',
	'FishingRod',
	'Gloves',
	'Helmet',
	'HiddenItem',
	'HybridFlask',
	'Jewel',
	'LabyrinthItem',
	'LabyrinthMapItem',
	'LabyrinthTrinket',
	'Leaguestone',
	'LifeFlask',
	'ManaFlask',
	'Map',
	'One Hand Axe',
	'One Hand Mace',
	'One Hand Sword',
	'PantheonSoul',
	'QuestItem',
	'Quiver',
	'Ring',
	'Rune Dagger',
	'Sceptre',
	'SentinelDrone',
	'Shield',
	'Staff',
	'Support Skill Gem',
	'Thrusting One Hand Sword',
	'Tincture',
	'Trinket',
	'Two Hand Axe',
	'Two Hand Mace',
	'Two Hand Sword',
	'UtilityFlask',
	'Wand',
	'Warstaff'
]);

const WHITE_LISTED_CLASSES = new Set([
	'AtlasCurrency',
	'MapFragment',
	'VaultKey',
	'CursedDucat',
	'SoulCore',
	'PinnacleKey_OLD', // PoE2 legacy keys
	'Breachstone',
]);

const BLACKLISTED_TAGS = new Set([
	'not_for_sale',
	'non_exchange_currency',
	'bestiary_net',
	'sextant',
	'captured_beast'
]);

type BaseItem = {
	name?: string;
	release_state?: string;
	item_class?: string;
	tags?: string[];
	properties?: {
		stack_size?: number | null;
	};
	visual_identity?: {
		dds_file?: string;
	};
};

type ItemEntry = {
	name?: string;
	icon?: string;
	filter_category?: Poe1FilterCategory | Poe2FilterCategory;
};

type StaticEntry = {
	image?: string;
};

type StaticResponse = {
	result?: { entries?: StaticEntry[] }[];
};

type IndexedIcon = {
	url: string;
	penalty: number;
};

type Counts = {
	kept: number;
	filtered: number;
};

const bump = (counts: Map<string, Counts>, key: string, field: keyof Counts) => {
	const entry = counts.get(key) ?? { kept: 0, filtered: 0 };
	entry[field] += 1;
	counts.set(key, entry);
};

const CURRENCY_PREFIX = 'Metadata/Items/Currency/';

const isFragment = (item: BaseItem): boolean => item.item_class === 'MapFragment';

const artKeyFromDds = (dds: string): string => {
	const withoutRoot = dds.startsWith('Art/') ? dds.slice(4) : dds;
	return withoutRoot.toLowerCase().endsWith('.dds') ? withoutRoot.slice(0, -4) : withoutRoot;
};

const fallbackIcon = (dds: string): string => {
	const file = dds.replace(/\.dds$/i, '.png');
	return `${CDN_ORIGIN}/image/${file}?scale=1`;
};

const writeAtomically = async (file: string, data: string | Uint8Array, createPath = false): Promise<number> => {
	const temporaryFile = `${file}.${crypto.randomUUID()}.tmp`;
	try {
		const bytes = await Bun.write(temporaryFile, data, { createPath });
		await rename(temporaryFile, file);
		return bytes;
	} catch (error) {
		await rm(temporaryFile, { force: true }).catch(() => {});
		throw error;
	}
};

const isWebp = (image: Buffer): boolean =>
	image.toString('latin1', 0, 4) === 'RIFF' && image.toString('latin1', 8, 12) === 'WEBP';

const resolveRepoeIcon = async (art: string, realm: Realm): Promise<string | undefined> => {
	const prefix = '2DItems/';
	if (!art.startsWith(prefix)) return;

	const relativeArt = art.slice(prefix.length);
	const segments = relativeArt.split('/');
	if (segments.some((segment) => !segment || segment === '.' || segment === '..' || /[\\\0]/.test(segment))) return;

	const encodedFile = `${segments.map((segment) => encodeURIComponent(segment)).join('/')}.webp`;
	const directory = `assets/item-icons/${realm === 'pc' ? 'poe1' : 'poe2'}`;
	const outputPath = path.resolve('static', directory, `${relativeArt}.webp`);
	const publicUrl = `/${directory}/${encodedFile}`;
	const cachedIcon = Bun.file(outputPath);
	if (await cachedIcon.exists() && isWebp(Buffer.from(await cachedIcon.slice(0, 12).arrayBuffer()))) {
		return publicUrl;
	}

	const url = `${REPOE_ICON_URLS[realm]}${encodedFile}`;
	const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
	if (!response.ok) {
		await response.body?.cancel();
		if (response.status === 404) return;
		throw new Error(`Failed to download RePoE icon from ${url}: ${response.status} ${response.statusText}`);
	}

	const image = Buffer.from(await response.arrayBuffer());
	if (!isWebp(image)) throw new Error(`Invalid WebP image from ${url}`);

	await writeAtomically(outputPath, image, true);
	return publicUrl;
};

const modifierPenalty = (params: Record<string, unknown>): number => {
	let score = 0;
	for (const [key, value] of Object.entries(params)) {
		if (ICON_PARAM_KEYS.has(key)) continue;
		if (value) score += 1;
	}
	return score;
};

const decodeImageArt = (image: string): { art: string; penalty: number } | null => {
	const filePath = image.split('?')[0];
	const generatedAt = filePath.indexOf('/gen/image/');
	if (generatedAt !== -1) {
		const segment = filePath.slice(generatedAt + '/gen/image/'.length).split('/')[0];
		const base64 = segment.replaceAll('-', '+').replaceAll('_', '/');
		let payload: unknown;
		try {
			payload = JSON.parse(new TextDecoder().decode(Uint8Array.fromBase64(base64)));
		} catch {
			return null;
		}
		const params = Array.isArray(payload) ? payload[payload.length - 1] : payload;
		if (!params || typeof params !== 'object' || !('f' in params) || typeof params.f !== 'string') return null;
		return { art: params.f, penalty: modifierPenalty(params as Record<string, unknown>) };
	}

	const directAt = filePath.indexOf('/image/Art/');
	if (directAt === -1) return null;
	let art = filePath.slice(directAt + '/image/Art/'.length);
	if (art.toLowerCase().endsWith('.png')) art = art.slice(0, -4);
	return { art, penalty: 0 };
};

const iconUrl = (image: string): string => (image.startsWith('http') ? image : `${CDN_ORIGIN}${image}`);

const loadStaticIcons = async (url: string): Promise<Map<string, string>> => {
	const response = await fetch(url, {
		headers: {
			Accept: 'application/json',
			'User-Agent': 'poe-charts (items:compress)'
		}
	});
	if (!response.ok) {
		throw new Error(`Failed to fetch trade static icons from ${url}: ${response.status} ${response.statusText}`);
	}

	const data = (await response.json()) as StaticResponse;
	if (!Array.isArray(data.result)) {
		throw new Error(`Trade static response from ${url} has no result array`);
	}

	const best = new Map<string, IndexedIcon>();
	for (const category of data.result) {
		for (const entry of category.entries ?? []) {
			if (!entry.image) continue;
			const parsed = decodeImageArt(entry.image);
			if (!parsed) continue;
			const current = best.get(parsed.art);
			if (current && parsed.penalty >= current.penalty) continue;
			best.set(parsed.art, { url: iconUrl(entry.image), penalty: parsed.penalty });
		}
	}

	const icons = new Map<string, string>();
	for (const [art, icon] of best) icons.set(art, icon.url);
	return icons;
};

const isFiltered = (itemPath: string, item: BaseItem, realm: Realm): boolean => {
	if (realm === 'pc' && isPoe1FossilOutcome(itemPath)) return true;
	if (realm === 'poe2' && isPoe2CatalogArtifact(itemPath, item)) return true;
	if ((item.tags ?? []).includes('non_exchange_currency')) return true;
	if (itemPath.startsWith(CURRENCY_PREFIX)) return false;
	if (item.item_class && WHITE_LISTED_CLASSES.has(item.item_class)) return false;
	if (realm === 'poe2' && item.item_class === 'Support Skill Gem') {
		return item.release_state === 'unreleased';
	}
	if (item.release_state === 'unreleased') return true;
	if (item.item_class && BLACKLISTED_CLASSES.has(item.item_class)) return true;
	if ((item.tags ?? []).some((tag) => BLACKLISTED_TAGS.has(tag))) return true;
	if (!isFragment(item) && item.properties?.stack_size == null) return true;
	return false;
};

const compress = async (
	data: Record<string, BaseItem>,
	outputPath: string,
	label: string,
	realm: Realm
): Promise<void> => {
	const kept: Record<string, ItemEntry> = {};
	const classes = new Map<string, Counts>();
	const categories = new Map<string, number>();
	const pendingIcons = new Map<string, { entry: ItemEntry; dds: string }[]>();
	let keptCount = 0;
	let filteredCount = 0;
	let matchedCount = 0;
	let fallbackCount = 0;

	for (const [itemPath, item] of Object.entries(data)) {
		const filtered = isFiltered(itemPath, item, realm);
		const field: keyof Counts = filtered ? 'filtered' : 'kept';
		bump(classes, item.item_class ?? '(none)', field);

		if (filtered) {
			filteredCount += 1;
			continue;
		}

		keptCount += 1;
		const entry: ItemEntry = {};
		if (item.name) entry.name = item.name;
		const dds = item.visual_identity?.dds_file;
		if (dds) {
			const art = artKeyFromDds(dds);
			const entries = pendingIcons.get(art) ?? [];
			entries.push({ entry, dds });
			pendingIcons.set(art, entries);
		}
		const category = realm === 'pc'
			? classifyPoe1Item(itemPath, item)
			: classifyPoe2Item(itemPath, item);
		entry.filter_category = category;
		categories.set(category, (categories.get(category) ?? 0) + 1);
		kept[itemPath] = entry;
	}

	let repoeCount = 0;
	const candidates = [...pendingIcons];
	for (let index = 0; index < candidates.length; index += ICON_DOWNLOAD_CONCURRENCY) {
		const batch = candidates.slice(index, index + ICON_DOWNLOAD_CONCURRENCY);
		await Promise.all(batch.map(async ([art, entries]) => {
			const icon = await resolveRepoeIcon(art, realm);
			if (!icon) return;
			for (const { entry } of entries) entry.icon = icon;
			pendingIcons.delete(art);
			repoeCount += entries.length;
		}));
	}

	if (pendingIcons.size) {
		const tradeIcons = await loadStaticIcons(TRADE_STATIC_URLS[realm]);
		for (const [art, entries] of pendingIcons) {
			const icon = tradeIcons.get(art);
			if (icon) {
				for (const { entry } of entries) entry.icon = icon;
				matchedCount += entries.length;
			} else if (realm === 'pc') {
				for (const { entry, dds } of entries) entry.icon = fallbackIcon(dds);
				fallbackCount += entries.length;
			}
		}
	}

	const ordered: Record<string, ItemEntry> = {};
	for (const itemPath of Object.keys(kept).sort((a, b) => a.localeCompare(b))) ordered[itemPath] = kept[itemPath];

	const json = `${JSON.stringify(ordered)}\n`;
	const bytes = await writeAtomically(outputPath, json);
	log.info('catalog.written', 'Wrote item catalog', {
		catalog: label, bytes, keptCount, filteredCount, matchedCount, fallbackCount, repoeCount,
		missingIconCount: keptCount - matchedCount - fallbackCount - repoeCount
	});

	const categoryRows = [...categories.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	log.info('catalog.categories', 'Items by category', {
		catalog: label,
		categories: categoryRows.map(([name, count]) => ({ name, count }))
	});

	const classRows = [...classes.entries()].sort(([a], [b]) => a.localeCompare(b));
	log.info('catalog.classes', 'Items by class', {
		catalog: label,
		classes: classRows.map(([name, counts]) => ({ name, kept: counts.kept, filtered: counts.filtered }))
	});
};

const loadJson = async (filePath: string): Promise<Record<string, BaseItem>> => {
	return await Bun.file(filePath).json() as Record<string, BaseItem>;
};

const loadPoe2Items = async (): Promise<Record<string, BaseItem>> => {
	try {
		return await loadJson(POE2_SOURCE_PATH);
	} catch (error) {
		const missing = error instanceof Error && 'code' in error && error.code === 'ENOENT';
		if (!missing) throw error;
	}

	log.info('catalog.download', 'Downloading PoE2 base items', { realm: 'poe2' });
	const response = await fetch(POE2_URL);
	if (!response.ok) {
		throw new Error(`Failed to download PoE2 base items: ${response.status} ${response.statusText}`);
	}
	return (await response.json()) as Record<string, BaseItem>;
};

await runCommand(log, async () => {
	await compress(await loadJson(SOURCE_PATH), OUTPUT_PATH, 'static/items.json', 'pc');
	await compress(await loadPoe2Items(), POE2_OUTPUT_PATH, 'static/items-poe2.json', 'poe2');
});
