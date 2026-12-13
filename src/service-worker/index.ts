import { version } from '$app/env';
import { immutable } from '$app/manifest';
import { asset, resolve } from '$app/paths';
import { self } from '$app/service-worker';

const scope = self.registration.scope;
const cachePrefix = `poe-charts-precache:${scope}:`;
const cacheName = `${cachePrefix}${version}`;
const absolute = (path: string) => new URL(path, scope).href;
const fallback = absolute(asset('offline.html'));
const appPaths = new Set<string>([resolve('/'), resolve('/chart')]);
const buildAssets = immutable.map(({ path }) => absolute(path));
const siteAssets = [
	asset('favicon-32x32.png'),
	asset('poe_charts_icon.svg'),
	asset('apple-touch-icon.png'),
	asset('app-icon-192.png'),
	asset('app-icon-512.png'),
	asset('site.webmanifest'),
	fallback
].map(absolute);
const precached = new Set([...buildAssets, ...siteAssets]);

self.addEventListener('install', (event) => {
	event.waitUntil((async () => {
		const cache = await caches.open(cacheName);
		await cache.addAll([
			...buildAssets,
			...siteAssets.map((url) => new Request(url, { cache: 'reload' }))
		]);
	})());
});

self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		const names = await caches.keys();
		await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
			.map((name) => caches.delete(name)));
		await self.clients.claim();
	})());
});

self.addEventListener('message', (event) => {
	if (event.data === 'poe-charts:version') event.source?.postMessage(version);
});

const readPrecache = (request: Request | string) =>
	caches.match(request, { cacheName }).catch(() => undefined);

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;

	if (request.mode === 'navigate' && appPaths.has(url.pathname)) {
		event.respondWith(fetch(request).catch(async (error) => {
			const offline = await readPrecache(fallback);
			if (offline) return offline;
			throw error;
		}));
	} else if (precached.has(url.href)) {
		event.respondWith(readPrecache(request).then((response) => response ?? fetch(request)));
	}
});
