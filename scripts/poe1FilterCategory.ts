export type Poe1FilterCategory =
	| 'Currency'
	| 'Essences'
	| 'Delve'
	| 'Threads'
	| 'Div Cards'
	| 'Delirium'
	| 'Legion'
	| 'Fragments'
	| 'Oils'
	| 'Catalysts'
	| 'Omens'
	| 'Tattoos'
	| 'Expedition'
	| 'Harvest'
	| 'Runegrafts'
	| 'Scarabs'
	| 'Other';

const ITEM_ROOT = 'Metadata/Items/';

// Use tags that identify the item itself. Generic tags such as "currency" and
// tags such as "breach_scarab" also appear on items with their own categories.
const tagRules: [Poe1FilterCategory, readonly string[]][] = [
	['Threads', ['thread']],
	['Div Cards', ['divination_card']],
	['Scarabs', ['scarab']],
	['Essences', ['essence']],
	['Delirium', ['affliction_orb', 'affliction_splinter']],
	['Legion', ['legion_splinter', 'incubator']],
	['Oils', ['mushrune']],
	['Catalysts', ['catalyst']],
	['Tattoos', ['str_tattoo', 'dex_tattoo', 'int_tattoo']],
	['Runegrafts', ['str_runegraft', 'dex_runegraft', 'int_runegraft']],
	['Expedition', ['expedition_currency_faction1', 'expedition_currency_faction2',
		'expedition_currency_faction3', 'expedition_currency_faction4']],
	['Fragments', ['atziri1', 'atziri2']],
	['Currency', ['breachstone', 'breachstone2', 'breachstone3', 'breachstone4', 'breachstone5',
		'breachstone_splinter', 'breach_blessing']]
];

const classCategories = new Map<string, Poe1FilterCategory>([
	['DivinationCard', 'Div Cards'],
	['DelveSocketableCurrency', 'Delve'],
	['DelveStackableSocketableCurrency', 'Delve'],
	['Incubator', 'Legion'],
	['IncubatorStackable', 'Legion'],
	['ExpeditionLogbook', 'Expedition'],
	['Breachstone', 'Currency'],
	['VaultKey', 'Currency'],
	['SoulCore', 'Currency']
]);

const pathRules: [Poe1FilterCategory, readonly string[]][] = [
	['Threads', ['Threads/']],
	['Div Cards', ['DivinationCards/']],
	['Delve', ['Currency/CurrencyDelveCrafting']],
	['Delirium', ['Currency/CurrencyAffliction']],
	['Legion', ['Currency/LegionCocoon', 'MapFragments/CurrencyLegionFragment']],
	['Omens', ['Currency/AncestralOmen']],
	['Tattoos', ['Currency/AncestralTattoo']],
	['Runegrafts', ['Currency/Runegraft']],
	['Expedition', ['Expedition/', 'Currency/CurrencyRefresh']],
	['Harvest', ['Currency/HarvestSeed']],
	['Fragments', ['Currency/CurrencyIncursionVial', 'Currency/CurrencyRitual']],
	['Currency', ['AtlasExiles/', 'Currency/Astrolabe', 'Currency/StackedAstrolabe',
		'Currency/CurrencyHellscape', 'Currency/CurrencyWishSupportGem']]
];

const overrides = new Map<string, Poe1FilterCategory>([
	['Currency/CurrencyCorruptMonolith', 'Essences'],
	['Currency/CurrencyExtractOil', 'Oils'],
	['Currency/CurrencyStackedThread', 'Threads'],
	['Currency/CurrencyStackedScarab', 'Scarabs']
]);

export const isPoe1FossilOutcome = (itemPath: string): boolean =>
	/^Metadata\/Items\/Currency\/RandomFossilOutcome\d+$/.test(itemPath);

export const classifyPoe1Item = (
	itemPath: string,
	{ item_class: itemClass = '', tags = [] }: { item_class?: string; tags?: readonly string[] }
): Poe1FilterCategory => {
	const relativePath = itemPath.startsWith(ITEM_ROOT) ? itemPath.slice(ITEM_ROOT.length) : itemPath;

	for (const [category, categoryTags] of tagRules) {
		if (categoryTags.some((tag) => tags.includes(tag))) return category;
	}

	const classCategory = classCategories.get(itemClass);
	if (classCategory) return classCategory;
	for (const [category, prefixes] of pathRules) {
		if (prefixes.some((prefix) => relativePath.startsWith(prefix))) return category;
	}
	if (relativePath.startsWith('MapFragments/') && relativePath.endsWith('AllflamePack')) return 'Currency';

	const override = overrides.get(relativePath);
	if (override) return override;

	if (itemClass === 'MapFragment' || relativePath.startsWith('MapFragments/')) return 'Fragments';
	if (relativePath.startsWith('MicrotransactionCurrency/') ||
		tags.includes('bestiary_net') || tags.includes('captured_beast')) return 'Other';
	if (itemClass === 'Gold' || itemClass === 'AtlasCurrency' || tags.includes('currency')) return 'Currency';
	return 'Other';
};
