import { env } from '$env/dynamic/private';

const OAUTH_BASE = 'https://www.pathofexile.com';
const CURRENCY_SCOPE = 'service:cxapi';

let cachedServiceToken: string | null = null;

export const getServiceAccessToken = async (fetchFn: typeof fetch): Promise<string | undefined> => {
	if (cachedServiceToken) return cachedServiceToken;

	const clientId = env.POE_CLIENT_ID;
	const clientSecret = env.POE_CLIENT_SECRET;
	if (!clientId || !clientSecret) return undefined;

	const body = new URLSearchParams({
		client_id: clientId,
		client_secret: clientSecret,
		grant_type: 'client_credentials',
		scope: CURRENCY_SCOPE
	});

	const response = await fetchFn(`${OAUTH_BASE}/oauth/token`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded'
		},
		body
	});

	if (!response.ok) {
		const oauthError = await response.text();
		throw new Error(`OAuth token request failed (${response.status}): ${oauthError || response.statusText}`);
	}

	const payload = (await response.json()) as { access_token?: string };
	if (!payload.access_token) {
		throw new Error('OAuth token response did not include an access_token.');
	}

	cachedServiceToken = payload.access_token;
	return cachedServiceToken;
};

export const hasClientCredentialsConfigured = (): boolean =>
	Boolean(env.POE_CLIENT_ID && env.POE_CLIENT_SECRET);
