<script lang="ts">
	type JsonValue = Record<string, unknown> | string | null;

	let authorizeClientId = $state('');
	let authorizeRedirectUri = $state('');
	let authorizeScope = $state('service:cxapi');
	let authorizeState = $state('');
	let authorizeCodeChallenge = $state('');
	let authorizeUrl = $state('');

	let grantType = $state<'client_credentials' | 'authorization_code' | 'refresh_token'>(
		'client_credentials'
	);
	let scope = $state('service:cxapi');
	let code = $state('');
	let codeVerifier = $state('');
	let refreshToken = $state('');
	let redirectUri = $state('');
	let tokenResponse = $state<JsonValue>(null);

	let introspectToken = $state('');
	let introspectManagementAccessToken = $state('');
	let introspectResponse = $state<JsonValue>(null);

	let revokeToken = $state('');
	let revokeManagementAccessToken = $state('');
	let revokeResponse = $state<JsonValue>(null);

	let loadingToken = $state(false);
	let loadingIntrospect = $state(false);
	let loadingRevoke = $state(false);

	const pretty = (value: JsonValue): string => JSON.stringify(value, null, 2);

	const buildAuthorizeUrl = () => {
		const query = new URLSearchParams({
			client_id: authorizeClientId,
			response_type: 'code',
			scope: authorizeScope
		});
		if (authorizeState) query.set('state', authorizeState);
		if (authorizeRedirectUri) query.set('redirect_uri', authorizeRedirectUri);
		if (authorizeCodeChallenge) {
			query.set('code_challenge', authorizeCodeChallenge);
			query.set('code_challenge_method', 'S256');
		}

		authorizeUrl = `https://www.pathofexile.com/oauth/authorize?${query.toString()}`;
	};

	const requestToken = async () => {
		loadingToken = true;
		tokenResponse = null;

		const payload: Record<string, string> = { grantType, scope };
		if (grantType === 'authorization_code') {
			payload.code = code;
			payload.codeVerifier = codeVerifier;
			payload.redirectUri = redirectUri;
		}
		if (grantType === 'refresh_token') {
			payload.refreshToken = refreshToken;
		}

		const response = await fetch('/api/oauth/token', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		tokenResponse = await response.json();
		loadingToken = false;
	};

	const runIntrospect = async () => {
		loadingIntrospect = true;
		introspectResponse = null;
		const response = await fetch('/api/oauth/introspect', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				token: introspectToken,
				managementAccessToken: introspectManagementAccessToken || undefined
			})
		});
		introspectResponse = await response.json();
		loadingIntrospect = false;
	};

	const runRevoke = async () => {
		loadingRevoke = true;
		revokeResponse = null;
		const response = await fetch('/api/oauth/revoke', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				token: revokeToken,
				managementAccessToken: revokeManagementAccessToken || undefined
			})
		});
		revokeResponse = await response.json();
		loadingRevoke = false;
	};
</script>

<main class="page">
	<h1>PoE OAuth Token Manager</h1>
	<p>
		Use this page to work with PoE OAuth endpoints: <code>/oauth/authorize</code>,
		<code>/oauth/token</code>, <code>/oauth/token/revoke</code>, and <code>/oauth/token/introspect</code>.
	</p>

	<section>
		<h2>Authorize URL Builder</h2>
		<div class="grid">
			<label>Client ID <input bind:value={authorizeClientId} /></label>
			<label>Redirect URI <input bind:value={authorizeRedirectUri} placeholder="https://example.com/callback" /></label>
			<label>Scopes <input bind:value={authorizeScope} placeholder="service:cxapi" /></label>
			<label>State <input bind:value={authorizeState} placeholder="random-csrf-state" /></label>
			<label>Code Challenge (PKCE S256) <input bind:value={authorizeCodeChallenge} /></label>
		</div>
		<button type="button" onclick={buildAuthorizeUrl}>Build authorize URL</button>
		{#if authorizeUrl}
			<p><a href={authorizeUrl} target="_blank" rel="noreferrer">Open /oauth/authorize</a></p>
			<pre>{authorizeUrl}</pre>
		{/if}
	</section>

	<section>
		<h2>Create Token (/oauth/token)</h2>
		<div class="grid">
			<label>
				Grant Type
				<select bind:value={grantType}>
					<option value="client_credentials">client_credentials</option>
					<option value="authorization_code">authorization_code</option>
					<option value="refresh_token">refresh_token</option>
				</select>
			</label>
			<label>Scope <input bind:value={scope} placeholder="service:cxapi" /></label>
			{#if grantType === 'authorization_code'}
				<label>Code <input bind:value={code} /></label>
				<label>Code Verifier <input bind:value={codeVerifier} /></label>
				<label>Redirect URI <input bind:value={redirectUri} /></label>
			{/if}
			{#if grantType === 'refresh_token'}
				<label>Refresh Token <input bind:value={refreshToken} /></label>
			{/if}
		</div>
		<button type="button" onclick={() => void requestToken()} disabled={loadingToken}>
			{loadingToken ? 'Requesting...' : 'Create token'}
		</button>
		{#if tokenResponse !== null}
			<pre>{pretty(tokenResponse)}</pre>
		{/if}
	</section>

	<section>
		<h2>Introspect Token (/oauth/token/introspect)</h2>
		<div class="grid">
			<label>Token <input bind:value={introspectToken} /></label>
			<label>
				Access Token with <code>oauth:introspect</code> scope (optional)
				<input bind:value={introspectManagementAccessToken} />
			</label>
		</div>
		<button type="button" onclick={() => void runIntrospect()} disabled={loadingIntrospect}>
			{loadingIntrospect ? 'Checking...' : 'Introspect token'}
		</button>
		{#if introspectResponse !== null}
			<pre>{pretty(introspectResponse)}</pre>
		{/if}
	</section>

	<section>
		<h2>Revoke Token (/oauth/token/revoke)</h2>
		<div class="grid">
			<label>Token <input bind:value={revokeToken} /></label>
			<label>
				Access Token with <code>oauth:revoke</code> scope (optional)
				<input bind:value={revokeManagementAccessToken} />
			</label>
		</div>
		<button type="button" onclick={() => void runRevoke()} disabled={loadingRevoke}>
			{loadingRevoke ? 'Revoking...' : 'Revoke token'}
		</button>
		{#if revokeResponse !== null}
			<pre>{pretty(revokeResponse)}</pre>
		{/if}
	</section>
</main>

<style>
	.page {
		max-width: 1100px;
		margin: 0 auto;
		padding: 2rem 1rem 3rem;
		color: #e2e8f0;
	}

	h1,
	h2 {
		margin: 0 0 0.75rem;
	}

	p {
		color: #94a3b8;
	}

	section {
		border: 1px solid #334155;
		border-radius: 0.6rem;
		padding: 1rem;
		margin-top: 1rem;
		background: #0b1220;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		margin-bottom: 0.75rem;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		font-size: 0.9rem;
	}

	input,
	select,
	button {
		background: #0f172a;
		color: #e2e8f0;
		border: 1px solid #334155;
		border-radius: 0.45rem;
		padding: 0.5rem 0.6rem;
	}

	button {
		cursor: pointer;
	}

	pre {
		background: #020617;
		border: 1px solid #1e293b;
		border-radius: 0.5rem;
		padding: 0.75rem;
		overflow-x: auto;
		font-size: 0.82rem;
	}

	a {
		color: #7dd3fc;
	}

	@media (max-width: 760px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}
</style>
