import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

const gitSha = process.env.GIT_SHA?.trim() ?? '';

export default defineConfig({
	plugins: [sveltekit()],
	define: {
		__APP_VERSION__: JSON.stringify(gitSha || 'develop')
	}
});
