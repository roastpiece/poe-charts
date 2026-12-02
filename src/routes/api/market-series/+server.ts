import { readSeries } from '$lib/chart/seriesApi.server';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const result = await readSeries(url);
	return result instanceof Response ? result : json(result);
};
