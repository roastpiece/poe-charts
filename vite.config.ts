import adapter from '@sveltejs/adapter-bun';
import { relative, sep } from 'node:path';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv } from 'vite';

const gitSha = Bun.env.GIT_SHA?.trim() ?? '';

export default defineConfig(({ command, mode }) => ({
	plugins: [
		sveltekit({
			preprocess: vitePreprocess(),
			compilerOptions: {
				// defaults to rune mode for the project, execept for `node_modules`. Can be removed in svelte 6.
				runes: ({ filename }) => {
					const relativePath = relative(import.meta.dirname, filename);
					const pathSegments = relativePath.toLowerCase().split(sep);
					const isExternalLibrary = pathSegments.includes('node_modules');

					return isExternalLibrary ? undefined : true;
				}
			},
			adapter: adapter({ precompress: true }),
			serviceWorker: { register: command === 'build' },
			experimental: { remoteFunctions: true },
			paths: { origin: loadEnv(mode, import.meta.dirname, 'ORIGIN').ORIGIN?.trim() || undefined },
			tracing: { server: true }
		})
	],
	define: { __APP_VERSION__: JSON.stringify(gitSha || 'develop') }
}));
