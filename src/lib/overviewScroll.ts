import type { OverviewInput } from './overviewPage.ts';

const STORAGE_KEY = 'overview-scroll';

export type OverviewReturnAnchor = {
	baseItem: string;
	fileKey: string;
	alternate: boolean;
	revision: string | null;
	viewportTop: number;
};

type SavedOverview = {
	href: string;
	top: number;
	input?: OverviewInput;
	anchor?: OverviewReturnAnchor;
};

const marketRows = () => Array.from(document.querySelectorAll<HTMLTableRowElement>(
	'[data-overview-group] > tr[data-overview-file]'
));

export const captureOverviewAnchor = (destination: URL, revision: string | null): OverviewReturnAnchor | undefined => {
	const rows = marketRows();
	const row = rows.find((row) => row.querySelector('a')?.href === destination.href) ??
		rows.find((row) => !row.hasAttribute('data-overview-alternate') && row.getBoundingClientRect().bottom > 0);
	const baseItem = row?.parentElement?.dataset.overviewGroup;
	const fileKey = row?.dataset.overviewFile;
	if (!row || !baseItem || !fileKey) return undefined;
	return {
		baseItem,
		fileKey,
		alternate: row.hasAttribute('data-overview-alternate'),
		revision,
		viewportTop: row.getBoundingClientRect().top
	};
};

export const findOverviewRow = (baseItem: string, alternateFileKey?: string) => marketRows().find((row) => {
	if (row.parentElement?.dataset.overviewGroup !== baseItem) return false;
	return alternateFileKey === undefined
		? !row.hasAttribute('data-overview-alternate')
		: row.hasAttribute('data-overview-alternate') && row.dataset.overviewFile === alternateFileKey;
});

export const readSavedOverview = (): SavedOverview | null => {
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const saved = JSON.parse(raw) as SavedOverview;
		if (typeof saved.href !== 'string' || !Number.isFinite(saved.top)) return null;
		if (saved.anchor && (
			typeof saved.anchor.baseItem !== 'string' ||
			typeof saved.anchor.fileKey !== 'string' ||
			typeof saved.anchor.alternate !== 'boolean' ||
			(saved.anchor.revision !== null && typeof saved.anchor.revision !== 'string') ||
			!Number.isFinite(saved.anchor.viewportTop)
		)) delete saved.anchor;
		return saved;
	} catch {
		return null;
	}
};

export const saveOverviewScroll = (href: string, top: number, input: OverviewInput, anchor?: OverviewReturnAnchor) => {
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ href, top, input, anchor } satisfies SavedOverview));
	} catch {
		// Navigation still works when session storage is disabled.
	}
};
