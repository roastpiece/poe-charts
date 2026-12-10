import { expect, mock, test } from 'bun:test';
import { cachedOverviewPairs } from '../src/lib/serverCache.server.ts';

test('concurrent requests resolving to the last page share the initial load', async () => {
	const load = mock(async (page: number) => ({ pairs: [], total: 105, page: Math.min(page, 3), lastPage: 3 }));
	const getPage = (page: number) => cachedOverviewPairs('pc', 'Standard', 'Currency', 'divine', '', page, 1, load);

	const [lastPage, samePage] = await Promise.all([getPage(4), getPage(5)]);

	expect(lastPage.page).toBe(3);
	expect(samePage).toBe(lastPage);
	expect(await getPage(3)).toBe(lastPage);
	expect(await getPage(2)).toMatchObject({ page: 2, total: 105 });
	expect(load.mock.calls).toEqual([[4], [2]]);
});

test('a warmed overview loads an uncached last page once using its resolved number', async () => {
	const load = mock(async (page: number) => ({ pairs: [], total: 105, page: Math.min(page, 3), lastPage: 3 }));
	const getPage = (page: number) => cachedOverviewPairs('pc', 'Standard', 'Currency', 'divine', '', page, 2, load);

	const firstPage = await getPage(1);
	const lastPage = await getPage(4);

	expect(firstPage.page).toBe(1);
	expect(lastPage.page).toBe(3);
	expect(await getPage(5)).toBe(lastPage);
	expect(await getPage(1)).toBe(firstPage);
	expect(load.mock.calls).toEqual([[1], [3]]);
});

test('an empty leaderboard caches page one', async () => {
	const load = mock(async () => ({ pairs: [], total: 0, page: 1, lastPage: 1 }));
	const getPage = (page: number) => cachedOverviewPairs('pc', 'Standard', 'Currency', 'divine', '', page, 3, load);

	const empty = await getPage(2);

	expect(empty).toMatchObject({ page: 1, total: 0, pairs: [] });
	expect(await getPage(1)).toBe(empty);
	expect(load).toHaveBeenCalledTimes(1);
});
