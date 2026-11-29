const STORAGE_KEY = 'overview-scroll';

type SavedOverview = {
	href: string;
	top: number;
};

const readSaved = (): SavedOverview | null => {
	if (typeof sessionStorage === 'undefined') return null;
	const raw = sessionStorage.getItem(STORAGE_KEY);
	if (!raw) return null;
	try {
		const saved = JSON.parse(raw) as SavedOverview;
		if (typeof saved.href !== 'string' || !Number.isFinite(saved.top)) return null;
		return saved;
	} catch {
		return null;
	}
};

export const saveOverviewScroll = (href: string, top: number) => {
	sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ href, top } satisfies SavedOverview));
};

export const readOverviewScroll = (href: string): number | null => {
	const saved = readSaved();
	if (!saved || saved.href !== href) return null;
	return saved.top;
};

export const readOverviewHref = (): string | null => readSaved()?.href ?? null;
