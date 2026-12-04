import { readSeries } from '#lib/chart/seriesApi.server.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const result = await readSeries(url);
	return result instanceof Response ? result : Response.json(result);
};
