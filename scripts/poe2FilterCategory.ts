export type Poe2FilterCategory =
	| 'Currency'
	| 'Essences'
	| 'Delirium'
	| 'Breach'
	| 'Abyss'
	| "Atziri's Temple"
	| 'Fragments'
	| 'Runes'
	| 'Ritual'
	| 'Soul Cores'
	| 'Idols'
	| 'Uncut Gems'
	| 'Expedition'
	| 'Gems'
	| 'Catalysts'
	| 'Omens'
	| 'Verisium'
	| 'Other';

type ItemMetadata = {
	name?: string;
	item_class?: string;
	tags?: readonly string[];
};

const ITEM_ROOT = 'Metadata/Items/';

// These families appear in the PoE2 export under their original PoE1 IDs.
const poe1OnlyFamilies = [
	'AtlasExiles/', 'Delve/', 'DivinationCards/', 'Heist/', 'Scarabs/',
	'Currency/Bestiary/', 'Currency/ScoutingReports/', 'Currency/HarvestSeed',
	'Currency/CurrencyDelveCrafting', 'Currency/CurrencyIncubation', 'Currency/CurrencyLegion',
	'Currency/CurrencyEldritch', 'Currency/CurrencyHellscape', 'Currency/CurrencyHarbingerBlessing',
	'Currency/CurrencyBreachUpgradeUnique', 'Currency/CurrencyIncursionVial',
	'Currency/CurrencyHeist', 'Currency/CurrencySealMap', 'Currency/CurrencyUpgradeMapTier',
	'Currency/CurrencyRerollMagic', 'Currency/CurrencyRerollMapType', 'Currency/CurrencyRerollUnique',
	'MapFragments/CurrencyLegionFragment', 'MapFragments/CurrencyMavenKey',
	'MapFragments/CurrencyHarvestBossKey', 'MapFragments/CurrencyOfferingToTheGoddess',
	'MapFragments/CurrencyFragmentPantheonFlask', 'MapFragments/FragmentPantheonFlask'
];

const excludedItems = new Set([
	'Currency/CurrencyAddGemExperience',
	'Currency/CurrencyConflictOrb',
	'Currency/CurrencyConvertToNormal',
	'Currency/CurrencyExtractOil',
	'Currency/CurrencyImprint',
	'Currency/CurrencyImprintOrb',
	'Currency/CurrencyIncursionCorrupt1',
	'Currency/CurrencyIncursionExtractAllSocketablesBench',
	'Currency/CurrencyItemiseCapturedMonster',
	'Currency/CurrencyItemisedCapturedMonster',
	'Currency/CurrencyItemisedProphecy',
	'Currency/CurrencyItemiseSextantModifier',
	'Currency/CurrencyItemisedSextantModifier',
	'Currency/CurrencyPassiveRefund',
	'Currency/CurrencyPerandusCoin',
	'Currency/CurrencyPortal',
	'Currency/CurrencyRerollSkillQualityType',
	'Currency/CurrencyRerollSocketColours',
	'Currency/CurrencyRerollSocketLinks',
	'Currency/CurrencyRerollSupportQualityType',
	'Currency/CurrencyRespecShapersOrb',
	'Currency/CurrencyRitualSplinter',
	'Currency/CurrencyRitualStone',
	'Currency/CurrencySilverCoin',
	'Currency/CurrencySkillGemToken',
	'Currency/CurrencyUpgradeInfluenceMod',
	'MapFragments/RitualFragment'
]);

const tagRules: [Poe2FilterCategory, readonly string[]][] = [
	['Essences', ['essence']],
	['Catalysts', ['catalyst', 'jewel_catalyst']],
	["Atziri's Temple", ['incursion_currency', 'soul_core_vaal']],
	['Delirium', ['mushrune', 'affliction_orb', 'affliction_splinter']],
	['Breach', ['breachstone', 'breachstone_splinter']],
	['Abyss', ['abyssal_eye']],
	['Idols', ['idol']],
	['Soul Cores', ['soul_core']],
	['Verisium', ['verisium_common', 'verisium_uncommon', 'verisium_rare', 'verisium_mythic']],
	['Expedition', [
		'expedition_logbook', 'expedition_currency_faction1', 'expedition_currency_faction2',
		'expedition_currency_faction3', 'expedition_currency_faction4'
	]]
];

const classCategories = new Map<string, Poe2FilterCategory>([
	['Omen', 'Omens'],
	['Breachstone', 'Breach'],
	['UncutSkillGemStackable', 'Uncut Gems'],
	['UncutSupportGemStackable', 'Uncut Gems'],
	['UncutReservationGemStackable', 'Uncut Gems'],
	['Support Skill Gem', 'Gems'],
	['Active Skill Gem', 'Gems']
]);

const pathRules: [Poe2FilterCategory, readonly string[]][] = [
	['Delirium', ['Currency/Delirium/']],
	['Breach', ['Currency/Breach/']],
	['Abyss', ['Currency/Abyss/', 'Currency/AbyssalBenchTicket']],
	['Idols', ['SoulCores/Carved']],
	['Verisium', ['Currency/CurrencyVerisium']],
	['Expedition', [
		'Expedition/', 'Currency/Expedition/', 'Currency/CurrencyRefreshExpedition',
		'Currency/CurrencyExpeditionShard', 'Currency/CurrencySetKalguuranSkillGemLevel',
		'Currency/CurrencyArcaneFlux'
	]],
	['Ritual', [
		'Currency/Ritual/', 'Currency/CurrencyRitualShard', 'MapFragments/CurrencyRitualBossFragment',
		'MapFragments/CurrencyWildwoodFragment'
	]]
];

const overrides = new Map<string, Poe2FilterCategory>([
	['SoulCores/AugmentAnoint', 'Delirium'],
	['Currency/Atlas/VaalAtlasKey', 'Fragments'],
	['Currency/CurrencyRerollRemnant', 'Verisium'],
	['Currency/CurrencyUpgradeInherentTo20', 'Expedition']
]);

export const isPoe2CatalogArtifact = (itemPath: string, item: ItemMetadata): boolean => {
	const relativePath = itemPath.slice(ITEM_ROOT.length);
	const name = item.name?.trim();
	const tags = item.tags ?? [];
	if (!name || /^\[DNT\b/i.test(name) || name === 'Coming Soon') return true;
	if (item.item_class === 'ConventionTreasure' || item.item_class === 'Microtransaction' ||
		relativePath.startsWith('MicrotransactionCurrency/')) return true;
	if (tags.includes('sextant')) return true;
	if (excludedItems.has(relativePath) || poe1OnlyFamilies.some((prefix) => relativePath.startsWith(prefix))) {
		return true;
	}
	if (/^Currency\/CurrencyBreach(?:Chaos|Cold|Fire|Lightning|Physical)Shard$/.test(relativePath)) return true;
	if (/^MapFragments\/(?:Currency)?(?:Vaal|Prophecy|Shaper|Elder|UberElder|Sirus)Fragment/.test(relativePath)) {
		return true;
	}
	if (/^MapFragments\/CurrencyBreachFragment(?:Chaos|Cold|Fire|Lightning|Physical)/.test(relativePath)) return true;
	return /^MapFragments\/(?:340|Classic|Vaal|Uber(?:EaterOfWorlds|Maven|SearingExarch|Shaper|Sirus|UberElder|Venarius)|(?:Tencent)?Voidborn)VaultKey$/.test(relativePath);
};

export const classifyPoe2Item = (
	itemPath: string,
	{ item_class: itemClass = '', tags = [] }: ItemMetadata
): Poe2FilterCategory => {
	const relativePath = itemPath.slice(ITEM_ROOT.length);
	for (const [category, categoryTags] of tagRules) {
		if (categoryTags.some((tag) => tags.includes(tag))) return category;
	}
	const classCategory = classCategories.get(itemClass);
	if (classCategory) return classCategory;
	for (const [category, prefixes] of pathRules) {
		if (prefixes.some((prefix) => relativePath.startsWith(prefix))) return category;
	}
	const override = overrides.get(relativePath);
	if (override) return override;

	// Some SoulCore records have only the shared rune tag, including the carved idols and Raven-Touched Shard.
	if (tags.includes('rune')) return 'Runes';
	if (itemClass === 'VaultKey' || itemClass === 'MapFragment' ||
		relativePath.startsWith('Pinnacle/') || relativePath.startsWith('Ultimatum/')) return 'Fragments';
	if (tags.includes('currency')) return 'Currency';
	return 'Other';
};
