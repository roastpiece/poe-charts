import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getServiceAccessToken, hasClientCredentialsConfigured } from '$lib/server/poe-oauth';

export const GET: RequestHandler = async ({ fetch }) => {
	if (!hasClientCredentialsConfigured()) {
		return json(
			{
				ok: false,
				error: 'Missing POE_CLIENT_ID or POE_CLIENT_SECRET in server environment.'
			},
			{ status: 400 }
		);
	}

	try {
		await getServiceAccessToken(fetch);
		return json({
			ok: true,
			message: 'OAuth client_credentials token acquired successfully for service:cxapi.'
		});
	} catch (error) {
		return json(
			{
				ok: false,
				error: error instanceof Error ? error.message : 'Unknown OAuth error.'
			},
			{ status: 502 }
		);
	}
};
