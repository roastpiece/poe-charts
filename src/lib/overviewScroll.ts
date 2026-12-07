import type { OverviewInput } from './overviewPage.ts';

const STORAGE_KEY = 'overview-scroll';

type SavedOverview = {
	href: string;
	top: number;
	input?: OverviewInput;
};

export const readSavedOverview = (): SavedOverview | null => {
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const saved = JSON.parse(raw) as SavedOverview;
		if (typeof saved.href !== 'string' || !Number.isFinite(saved.top)) return null;
		return saved;
	} catch {
		return null;
	}
};

export const saveOverviewScroll = (href: string, top: number, input: OverviewInput) => {
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ href, top, input } satisfies SavedOverview));
	} catch {
		// Navigation still works when session storage is disabled.
	}
};

export const readOverviewScroll = (href: string): number | null => {
	const saved = readSavedOverview();
	return saved?.href === href ? saved.top : null;
};
