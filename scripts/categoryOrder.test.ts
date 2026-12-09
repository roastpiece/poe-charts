import { expect, test } from 'bun:test';
import { categoryNames, sortByCategoryList } from '../src/lib/categoryOrder.ts';

const markdown = await Bun.file(new URL('../data/Categories.md', import.meta.url)).text();

test('category order follows the top-level names in Categories.md', () => {
	const poe1 = categoryNames(markdown, 'POE 1');
	const poe2 = categoryNames(markdown, 'POE 2');

	expect(poe1).toEqual([
		'Currency',
		'Essences',
		'Delve',
		'Threads',
		'Div Cards',
		'Delirium',
		'Legion',
		'Fragments',
		'Oils',
		'Catalysts',
		'omens',
		'tattoos',
		'Expedition',
		'Harvest',
		'Runegrafts'
	]);
	expect(poe2[0]).toBe('Currency');
	expect(poe2.at(-1)).toBe('Other');
	expect(poe1).not.toContain('Resonators');
	expect(poe2).not.toContain('shaper fragments');
});

test('listed categories stay in file order and unlisted names sort after them', () => {
	const order = categoryNames(markdown, 'POE 1');
	expect(sortByCategoryList(['Tattoos', 'Scarabs', 'Currency', 'Omens'], order)).toEqual([
		'Currency',
		'Omens',
		'Tattoos',
		'Scarabs'
	]);
});
