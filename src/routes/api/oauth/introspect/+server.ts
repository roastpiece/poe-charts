import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getOAuthClientCredentials, postOAuthForm } from '$lib/server/poe-oauth-management';

type IntrospectRequestBody = {
	token?: string;
	managementAccessToken?: string;
};

export const POST: RequestHandler = async ({ fetch, request }) => {
	const credentials = getOAuthClientCredentials();
	if (!credentials) {
		return json(
			{
				error: 'Missing POE_CLIENT_ID or POE_CLIENT_SECRET in server environment.'
			},
			{ status: 400 }
		);
	}

	const body = (await request.json()) as IntrospectRequestBody;
	if (!body.token) {
		return json({ error: 'token is required.' }, { status: 400 });
	}

	const params = new URLSearchParams({
		client_id: credentials.clientId,
		client_secret: credentials.clientSecret,
		token: body.token
	});

	const result = await postOAuthForm(fetch, '/oauth/token/introspect', params, body.managementAccessToken);
	return json(result.payload, { status: result.status });
};
