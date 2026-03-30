import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getOAuthClientCredentials, postOAuthForm } from '$lib/server/poe-oauth-management';

type TokenRequestBody = {
	grantType?: 'authorization_code' | 'client_credentials' | 'refresh_token';
	scope?: string;
	code?: string;
	redirectUri?: string;
	codeVerifier?: string;
	refreshToken?: string;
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

	const body = (await request.json()) as TokenRequestBody;
	const grantType = body.grantType ?? 'client_credentials';

	const params = new URLSearchParams({
		client_id: credentials.clientId,
		client_secret: credentials.clientSecret,
		grant_type: grantType
	});

	if (body.scope) params.set('scope', body.scope);
	if (grantType === 'authorization_code') {
		if (!body.code || !body.redirectUri || !body.codeVerifier) {
			return json(
				{
					error:
						'authorization_code flow requires code, redirectUri, and codeVerifier in the request body.'
				},
				{ status: 400 }
			);
		}
		params.set('code', body.code);
		params.set('redirect_uri', body.redirectUri);
		params.set('code_verifier', body.codeVerifier);
	}

	if (grantType === 'refresh_token') {
		if (!body.refreshToken) {
			return json(
				{
					error: 'refresh_token flow requires refreshToken in the request body.'
				},
				{ status: 400 }
			);
		}
		params.set('refresh_token', body.refreshToken);
	}

	const result = await postOAuthForm(fetch, '/oauth/token', params);
	return json(result.payload, { status: result.status });
};
