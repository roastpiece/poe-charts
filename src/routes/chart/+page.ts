import { browser } from '$app/env';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ setHeaders }) => {
	if (!browser) setHeaders({ 'x-robots-tag': 'noindex' });
};
