import { marketOptionsJson } from '#lib/common/db/marketOptionsBody.ts';
import { isRealm } from '#lib/common/realm.ts';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const HOUR_SECONDS = 3600;

/** Seconds until the next UTC hour. An exact hour boundary stays fresh for the following hour. */
const maxAgeUntilNextHour = (nowMs = Date.now()): number => {
	const unixSeconds = Math.floor(nowMs / 1000);
	return HOUR_SECONDS - (unixSeconds % HOUR_SECONDS);
};

export const GET: RequestHandler = async ({ params }) => {
	if (!isRealm(params.realm)) error(404, 'Unknown realm.');
	const body = await marketOptionsJson(params.realm, params.league);
	return new Response(new Uint8Array(body), {
		headers: {
			'content-type': 'application/json',
			'cache-control': `public, max-age=${maxAgeUntilNextHour()}`
		}
	});
};
