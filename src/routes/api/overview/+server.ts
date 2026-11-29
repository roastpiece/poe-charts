import { loadOverview } from '$lib/overviewData';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const data = await loadOverview(url);
	return json(data, {
		headers: { 'cache-control': 'private, max-age=60' }
	});
};
