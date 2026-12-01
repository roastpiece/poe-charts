import fs from 'node:fs/promises';
import path from 'node:path';

const SOURCE_PATH = path.resolve('data/base_items.json');
const OUTPUT_PATH = path.resolve('static/items.json');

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
	'MapFragment',
	'VaultKey',
	'CursedDucat'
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
	dds?: string;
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

const isFiltered = (itemPath: string, item: BaseItem): boolean => {
	if ((item.tags ?? []).includes('non_exchange_currency')) return true;
	if (itemPath.startsWith(CURRENCY_PREFIX)) return false;
	if (item.item_class && WHITE_LISTED_CLASSES.has(item.item_class)) return false;
	if (item.release_state === 'unreleased') return true;
	if (item.item_class && BLACKLISTED_CLASSES.has(item.item_class)) return true;
	if ((item.tags ?? []).some((tag) => BLACKLISTED_TAGS.has(tag))) return true;
	if (!isFragment(item) && item.properties?.stack_size == null) return true;
	return false;
};

const printRows = (title: string, rows: [string, Counts][], onlyFiltered: boolean) => {
	console.log(`\n${title}`);
	if (rows.length === 0) {
		console.log('  (none)');
		return;
	}
	for (const [name, counts] of rows) {
		if (onlyFiltered) console.log(`  ${name}  filtered ${counts.filtered}`);
		else console.log(`  ${name}  kept ${counts.kept}  filtered ${counts.filtered}`);
	}
};

const content = await fs.readFile(SOURCE_PATH, { encoding: 'utf8' });
const data = JSON.parse(content) as Record<string, BaseItem>;

const kept: Record<string, ItemEntry> = {};
const classes = new Map<string, Counts>();
const tags = new Map<string, Counts>();
const categories = new Map<string, number>();
let keptCount = 0;
let filteredCount = 0;

for (const [itemPath, item] of Object.entries(data)) {
	const filtered = isFiltered(itemPath, item);
	const field: keyof Counts = filtered ? 'filtered' : 'kept';
	bump(classes, item.item_class ?? '(none)', field);
	for (const tag of item.tags ?? []) bump(tags, tag, field);

	if (filtered) {
		filteredCount += 1;
		continue;
	}

	const category = itemPath.split('/')[2] || '(none)';
	categories.set(category, (categories.get(category) ?? 0) + 1);
	keptCount += 1;
	const entry: ItemEntry = {};
	if (item.name) entry.name = item.name;
	const dds = item.visual_identity?.dds_file;
	if (dds) entry.dds = dds;
	kept[itemPath] = entry;
}

const ordered: Record<string, ItemEntry> = {};
for (const itemPath of Object.keys(kept).sort((a, b) => a.localeCompare(b))) ordered[itemPath] = kept[itemPath];

const json = `${JSON.stringify(ordered)}\n`;
await fs.writeFile(OUTPUT_PATH, json);

const bytes = Buffer.byteLength(json);
console.log(`Kept ${keptCount}, filtered ${filteredCount}, wrote static/items.json (${bytes} bytes)`);

console.log('\nKept items by category:');
const categoryRows = [...categories.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
for (const [name, count] of categoryRows) console.log(`  ${name}  ${count}`);

const byName = (a: [string, Counts], b: [string, Counts]) => a[0].localeCompare(b[0]);
const classRows = [...classes.entries()].sort(byName);
const tagRows = [...tags.entries()].sort(byName);

printRows(
	'Kept item classes:',
	classRows.filter(([, counts]) => counts.kept > 0),
	false
);
printRows(
	'Filtered item classes:',
	classRows.filter(([, counts]) => counts.kept === 0),
	true
);
