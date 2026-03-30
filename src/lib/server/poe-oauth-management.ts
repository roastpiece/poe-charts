import { env } from '$env/dynamic/private';

const OAUTH_BASE = 'https://www.pathofexile.com';

export const getOAuthClientCredentials = (): { clientId: string; clientSecret: string } | null => {
	const clientId = env.POE_CLIENT_ID;
	const clientSecret = env.POE_CLIENT_SECRET;
	if (!clientId || !clientSecret) return null;
	return { clientId, clientSecret };
};

export const postOAuthForm = async (
	fetchFn: typeof fetch,
	path: '/oauth/token' | '/oauth/token/revoke' | '/oauth/token/introspect',
	params: URLSearchParams,
	managementAccessToken?: string
) => {
	const headers: Record<string, string> = {
		'Content-Type': 'application/x-www-form-urlencoded'
	};

	if (managementAccessToken) {
		headers.Authorization = `Bearer ${managementAccessToken}`;
	}

	const response = await fetchFn(`${OAUTH_BASE}${path}`, {
		method: 'POST',
		headers,
		body: params
	});

	const text = await response.text();
	let payload: unknown = null;
	try {
		payload = text ? JSON.parse(text) : null;
	} catch {
		payload = text;
	}

	return {
		ok: response.ok,
		status: response.status,
		payload
	};
};
