import { pairRecord } from '#lib/common/db/ticks.ts';
import type { MarketSeriesEntry } from './types';

export const SERIES_CACHE_DB = 'poe-charts';
export const SERIES_CACHE_STORE = 'series';
export const SERIES_CACHE_LIMIT = 24;
export const PROVISIONAL_TTL_MS = 5 * 60 * 1000;

const DB_VERSION = 1;
const TOUCH_PERSIST_MS = 60 * 1000;

export type CompactTick = [
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number
];

export type CoveredRange = [number, number];

export type ProvisionalRange = {
	start: number;
	end: number;
	expiresAt: number;
};

export type SeriesCacheRecord = {
	realm?: string;
	league: string;
	marketFile: string;
	baseItem: string;
	quoteItem: string;
	ticks: CompactTick[];
	ranges: CoveredRange[];
	provisional: ProvisionalRange[];
	touchedAt: number;
};

export type SeriesLookup = {
	baseItem: string;
	quoteItem: string;
	entries: MarketSeriesEntry[];
	gaps: CoveredRange[];
};

export type StoredSeriesRange = {
	realm: string;
	league: string;
	marketFile: string;
	baseItem: string;
	quoteItem: string;
	start: number;
	end: number;
	leagueLatest: number | null;
	entries: MarketSeriesEntry[];
	now?: number;
};

const memory = new Map<string, SeriesCacheRecord>();
const lastPersistedTouch = new Map<string, number>();
let chain: Promise<unknown> = Promise.resolve();
let databasePromise: Promise<IDBDatabase> | null = null;

const cacheKey = (realm: string, league: string, marketFile: string): string => {
	// PoE2 1.0 reuses these league names for new economies.
	const version = realm === 'poe2' && (league === 'Standard' || league === 'Hardcore') ? '1.0\0' : '';
	return `${version}${realm}\0${league}\0${marketFile}`;
};

const normalizeRange = (start: number, end: number): CoveredRange | null => {
	if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
	const from = Math.floor(start);
	const to = Math.floor(end);
	if (from > to) return null;
	return [from, to];
};

export const mergeRanges = (ranges: CoveredRange[]): CoveredRange[] => {
	const sorted = ranges
		.map(([start, end]) => normalizeRange(start, end))
		.filter((range): range is CoveredRange => range !== null)
		.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

	const merged: CoveredRange[] = [];
	for (const [start, end] of sorted) {
		const last = merged[merged.length - 1];
		if (!last || start > last[1] + 1) {
			merged.push([start, end]);
			continue;
		}
		if (end > last[1]) last[1] = end;
	}
	return merged;
};

export const subtractRange = (ranges: CoveredRange[], cut: CoveredRange): CoveredRange[] => {
	const removed = normalizeRange(cut[0], cut[1]);
	if (!removed) return mergeRanges(ranges);

	const remaining: CoveredRange[] = [];
	for (const range of mergeRanges(ranges)) {
		const [start, end] = range;
		if (end < removed[0] || start > removed[1]) {
			remaining.push(range);
			continue;
		}
		if (start < removed[0]) remaining.push([start, removed[0] - 1]);
		if (end > removed[1]) remaining.push([removed[1] + 1, end]);
	}
	return remaining;
};

export const uncovered = (ranges: CoveredRange[], start: number, end: number): CoveredRange[] => {
	const span = normalizeRange(start, end);
	if (!span) return [];

	const gaps: CoveredRange[] = [];
	let cursor = span[0];
	for (const [rawStart, rawEnd] of mergeRanges(ranges)) {
		const from = Math.max(rawStart, span[0]);
		const to = Math.min(rawEnd, span[1]);
		if (from > span[1] || to < span[0]) continue;
		if (from > cursor) gaps.push([cursor, from - 1]);
		if (to + 1 > cursor) cursor = to + 1;
		if (cursor > span[1]) break;
	}
	if (cursor <= span[1]) gaps.push([cursor, span[1]]);
	return gaps;
};

export const coverageForFetch = (
	start: number,
	end: number,
	leagueLatest: number | null,
	now: number
): { start: number; end: number; expiresAt: number | null } | null => {
	const span = normalizeRange(start, end);
	if (!span) return null;
	if (leagueLatest == null || !Number.isFinite(leagueLatest)) {
		return { start: span[0], end: span[1], expiresAt: now + PROVISIONAL_TTL_MS };
	}

	const coveredEnd = Math.min(span[1], Math.floor(leagueLatest));
	if (span[0] > coveredEnd) return null;
	return { start: span[0], end: coveredEnd, expiresAt: null };
};

const amount = (record: Record<string, number> | undefined, key: string): number => {
	const value = record?.[key];
	return typeof value === 'number' && Number.isFinite(value) ? value : 0;
};

export const encodeTick = (entry: MarketSeriesEntry, baseItem: string, quoteItem: string): CompactTick | null => {
	if (!Number.isFinite(entry.timestamp)) return null;
	return [
		Math.floor(entry.timestamp),
		amount(entry.highest_ratio, baseItem),
		amount(entry.highest_ratio, quoteItem),
		amount(entry.lowest_ratio, baseItem),
		amount(entry.lowest_ratio, quoteItem),
		amount(entry.volume_traded, baseItem),
		amount(entry.volume_traded, quoteItem),
		amount(entry.highest_stock, baseItem),
		amount(entry.highest_stock, quoteItem),
		amount(entry.lowest_stock, baseItem),
		amount(entry.lowest_stock, quoteItem)
	];
};

export const decodeTick = (tick: CompactTick, baseItem: string, quoteItem: string): MarketSeriesEntry => {
	return {
		timestamp: tick[0],
		highest_ratio: pairRecord(baseItem, quoteItem, tick[1], tick[2]),
		lowest_ratio: pairRecord(baseItem, quoteItem, tick[3], tick[4]),
		volume_traded: pairRecord(baseItem, quoteItem, tick[5], tick[6]),
		highest_stock: pairRecord(baseItem, quoteItem, tick[7], tick[8]),
		lowest_stock: pairRecord(baseItem, quoteItem, tick[9], tick[10])
	};
};

const isCompactTick = (value: unknown): value is CompactTick => {
	return Array.isArray(value) && value.length === 11 && value.every((entry) => typeof entry === 'number' && Number.isFinite(entry));
};

const isCoveredRange = (value: unknown): value is CoveredRange => {
	return (
		Array.isArray(value) &&
		value.length === 2 &&
		typeof value[0] === 'number' &&
		typeof value[1] === 'number' &&
		value[0] <= value[1]
	);
};

const isProvisionalRange = (value: unknown): value is ProvisionalRange => {
	if (!value || typeof value !== 'object') return false;
	const range = value as ProvisionalRange;
	return (
		typeof range.start === 'number' &&
		typeof range.end === 'number' &&
		range.start <= range.end &&
		typeof range.expiresAt === 'number'
	);
};

const isRecord = (value: unknown): value is SeriesCacheRecord => {
	if (!value || typeof value !== 'object') return false;
	const record = value as SeriesCacheRecord;
	return (
		typeof record.league === 'string' &&
		typeof record.marketFile === 'string' &&
		typeof record.baseItem === 'string' &&
		typeof record.quoteItem === 'string' &&
		Array.isArray(record.ticks) &&
		Array.isArray(record.ranges) &&
		Array.isArray(record.provisional) &&
		typeof record.touchedAt === 'number'
	);
};

const sanitizeRecord = (value: unknown): SeriesCacheRecord | null => {
	if (!isRecord(value)) return null;
	return {
		realm: typeof value.realm === 'string' && value.realm.length > 0 ? value.realm : undefined,
		league: value.league,
		marketFile: value.marketFile,
		baseItem: value.baseItem,
		quoteItem: value.quoteItem,
		ticks: value.ticks.filter(isCompactTick).sort((a, b) => a[0] - b[0]),
		ranges: mergeRanges(value.ranges.filter(isCoveredRange)),
		provisional: value.provisional.filter(isProvisionalRange),
		touchedAt: value.touchedAt
	};
};

const emptyRecord = (
	realm: string,
	league: string,
	marketFile: string,
	baseItem: string,
	quoteItem: string,
	now: number
): SeriesCacheRecord => {
	return {
		realm,
		league,
		marketFile,
		baseItem,
		quoteItem,
		ticks: [],
		ranges: [],
		provisional: [],
		touchedAt: now
	};
};

const mergeTicks = (existing: CompactTick[], incoming: CompactTick[]): CompactTick[] => {
	if (incoming.length === 0) return existing;
	const byTimestamp = new Map<number, CompactTick>();
	for (const tick of existing) byTimestamp.set(tick[0], tick);
	for (const tick of incoming) byTimestamp.set(tick[0], tick);
	return Array.from(byTimestamp.values()).sort((a, b) => a[0] - b[0]);
};

const lowerBound = (ticks: CompactTick[], timestamp: number): number => {
	let lo = 0;
	let hi = ticks.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (ticks[mid][0] < timestamp) lo = mid + 1;
		else hi = mid;
	}
	return lo;
};

const activeRanges = (record: SeriesCacheRecord, now: number): CoveredRange[] => {
	const provisional = record.provisional
		.filter((range) => range.expiresAt > now)
		.map((range) => [range.start, range.end] as CoveredRange);
	return mergeRanges([...record.ranges, ...provisional]);
};

const entriesInRanges = (record: SeriesCacheRecord, ranges: CoveredRange[]): MarketSeriesEntry[] => {
	const entries: MarketSeriesEntry[] = [];
	for (const [start, end] of ranges) {
		for (let index = lowerBound(record.ticks, start); index < record.ticks.length; index += 1) {
			const tick = record.ticks[index];
			if (tick[0] > end) break;
			entries.push(decodeTick(tick, record.baseItem, record.quoteItem));
		}
	}
	return entries;
};

const applyCoverage = (record: SeriesCacheRecord, start: number, end: number, expiresAt: number | null, now: number) => {
	const span = normalizeRange(start, end);
	if (!span) return;

	if (expiresAt == null) {
		record.ranges = mergeRanges([...record.ranges, span]);
		record.provisional = record.provisional.flatMap((range) => {
			if (range.expiresAt <= now) return [];
			return subtractRange([[range.start, range.end]], span).map(([pieceStart, pieceEnd]) => ({
				start: pieceStart,
				end: pieceEnd,
				expiresAt: range.expiresAt
			}));
		});
		return;
	}

	record.provisional = record.provisional.filter((range) => range.expiresAt > now);
	let pieces: CoveredRange[] = [span];
	for (const covered of record.ranges) {
		pieces = pieces.flatMap((piece) => subtractRange([piece], covered));
	}
	for (const [pieceStart, pieceEnd] of pieces) {
		record.provisional.push({ start: pieceStart, end: pieceEnd, expiresAt });
	}
};

const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
	const run = chain.then(task, task);
	chain = run.then(
		() => undefined,
		() => undefined
	);
	return run;
};

const canUseIndexedDb = (): boolean => typeof indexedDB !== 'undefined';

const openDatabase = (): Promise<IDBDatabase> => {
	if (!databasePromise) {
		databasePromise = new Promise((resolve, reject) => {
			const request = indexedDB.open(SERIES_CACHE_DB, DB_VERSION);
			request.onupgradeneeded = () => {
				const database = request.result;
				if (!database.objectStoreNames.contains(SERIES_CACHE_STORE)) {
					database.createObjectStore(SERIES_CACHE_STORE);
				}
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => {
				databasePromise = null;
				reject(request.error ?? new Error('Failed to open chart cache'));
			};
		});
	}
	return databasePromise;
};

const isQuotaError = (error: unknown): boolean => {
	if (!error || typeof error !== 'object') return false;
	const name = 'name' in error ? String(error.name) : '';
	const code = 'code' in error ? error.code : undefined;
	return name === 'QuotaExceededError' || code === 22;
};

const runRequest = <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
	return openDatabase().then(
		(database) =>
			new Promise((resolve, reject) => {
				let settled = false;
				const succeed = (value: T) => {
					if (settled) return;
					settled = true;
					resolve(value);
				};
				const fail = (error: unknown) => {
					if (settled) return;
					settled = true;
					reject(error ?? new Error('Chart cache request failed'));
				};

				const transaction = database.transaction(SERIES_CACHE_STORE, mode);
				const request = run(transaction.objectStore(SERIES_CACHE_STORE));
				request.onsuccess = () => succeed(request.result);
				request.onerror = () => fail(request.error);
				transaction.onerror = () => fail(transaction.error);
				transaction.onabort = () => fail(transaction.error);
			})
	);
};

const idbGet = async (key: string): Promise<SeriesCacheRecord | null> => {
	const result = await runRequest('readonly', (store) => store.get(key));
	return sanitizeRecord(result);
};

const idbPut = async (key: string, record: SeriesCacheRecord): Promise<void> => {
	await runRequest('readwrite', (store) => store.put(record, key));
};

const idbDelete = async (key: string): Promise<void> => {
	await runRequest('readwrite', (store) => store.delete(key));
};

const readStoredTouches = async (): Promise<{ key: string; touchedAt: number }[]> => {
	const database = await openDatabase();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction(SERIES_CACHE_STORE, 'readonly');
		const request = transaction.objectStore(SERIES_CACHE_STORE).openCursor();
		const entries: { key: string; touchedAt: number }[] = [];
		request.onsuccess = () => {
			const cursor = request.result;
			if (!cursor) {
				resolve(entries);
				return;
			}
			if (typeof cursor.primaryKey === 'string' && isRecord(cursor.value)) {
				const key = cursor.primaryKey;
				entries.push({ key, touchedAt: memory.get(key)?.touchedAt ?? cursor.value.touchedAt });
			}
			cursor.continue();
		};
		request.onerror = () => reject(request.error);
		transaction.onabort = () => reject(transaction.error);
	});
};

const deleteOldest = async (keepKey: string): Promise<boolean> => {
	const records = await readStoredTouches();
	const oldest = records
		.filter((entry) => entry.key !== keepKey)
		.sort((a, b) => a.touchedAt - b.touchedAt)[0];
	if (!oldest) return false;
	await idbDelete(oldest.key);
	memory.delete(oldest.key);
	return true;
};

const trimToLimit = async (keepKey: string): Promise<void> => {
	const records = await readStoredTouches();
	if (records.length <= SERIES_CACHE_LIMIT) return;

	const sorted = records.sort((a, b) => a.touchedAt - b.touchedAt);

	let extra = records.length - SERIES_CACHE_LIMIT;
	for (const entry of sorted) {
		if (extra <= 0) break;
		if (entry.key === keepKey) continue;
		await idbDelete(entry.key);
		memory.delete(entry.key);
		extra -= 1;
	}
};

const persistRecord = async (key: string, record: SeriesCacheRecord): Promise<void> => {
	if (!canUseIndexedDb()) return;
	try {
		await idbPut(key, record);
		lastPersistedTouch.set(key, record.touchedAt);
		await trimToLimit(key);
	} catch (error) {
		if (!isQuotaError(error)) return;
		const deleted = await deleteOldest(key).catch(() => false);
		if (!deleted) return;
		try {
			await idbPut(key, record);
			lastPersistedTouch.set(key, record.touchedAt);
		} catch {
			return;
		}
	}
};

const readRecord = async (realm: string, league: string, marketFile: string): Promise<SeriesCacheRecord | null> => {
	const key = cacheKey(realm, league, marketFile);
	const cached = memory.get(key);
	if (cached) return cached;
	if (!canUseIndexedDb()) return null;

	try {
		const stored = await idbGet(key);
		if (!stored) return null;
		memory.set(key, stored);
		return stored;
	} catch {
		return null;
	}
};

const miss = (start: number, end: number): SeriesLookup => {
	const span = normalizeRange(start, end);
	return {
		baseItem: '',
		quoteItem: '',
		entries: [],
		gaps: span ? [span] : []
	};
};

export const lookupSeries = (
	realm: string,
	league: string,
	marketFile: string,
	start: number,
	end: number,
	now = Date.now()
): Promise<SeriesLookup> => {
	return enqueue(async () => {
		try {
			const record = await readRecord(realm, league, marketFile);
			if (!record) return miss(start, end);

			const key = cacheKey(realm, league, marketFile);
			const previousTouch = lastPersistedTouch.get(key) ?? record.touchedAt;
			record.touchedAt = now;
			if (now - previousTouch > TOUCH_PERSIST_MS) await persistRecord(key, record);

			const covered = activeRanges(record, now);
			const windows = covered
				.map(([rangeStart, rangeEnd]) => {
					const from = Math.max(rangeStart, Math.floor(start));
					const to = Math.min(rangeEnd, Math.floor(end));
					return from <= to ? ([from, to] as CoveredRange) : null;
				})
				.filter((range): range is CoveredRange => range !== null);

			return {
				baseItem: record.baseItem,
				quoteItem: record.quoteItem,
				entries: entriesInRanges(record, windows),
				gaps: uncovered(covered, start, end)
			};
		} catch {
			return miss(start, end);
		}
	});
};

export const storeSeriesRange = (input: StoredSeriesRange): Promise<void> => {
	const now = input.now ?? Date.now();
	return enqueue(async () => {
		try {
			if (!input.league || !input.marketFile || !input.baseItem || !input.quoteItem) return;

			const coverage = coverageForFetch(input.start, input.end, input.leagueLatest, now);
			const ticks = input.entries
				.map((entry) => encodeTick(entry, input.baseItem, input.quoteItem))
				.filter((tick): tick is CompactTick => tick !== null);

			if (!coverage && ticks.length === 0) return;

			const key = cacheKey(input.realm, input.league, input.marketFile);
			const record =
				(await readRecord(input.realm, input.league, input.marketFile)) ??
				emptyRecord(input.realm, input.league, input.marketFile, input.baseItem, input.quoteItem, now);

			record.realm = input.realm;
			record.baseItem = input.baseItem;
			record.quoteItem = input.quoteItem;
			record.ticks = mergeTicks(record.ticks, ticks);
			record.touchedAt = now;
			if (coverage) applyCoverage(record, coverage.start, coverage.end, coverage.expiresAt, now);
			memory.set(key, record);
			await persistRecord(key, record);
		} catch {
			return;
		}
	});
};
