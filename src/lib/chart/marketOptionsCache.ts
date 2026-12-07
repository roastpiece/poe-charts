import type { MarketOptions } from './types';

const DB_NAME = 'poe-charts-options';
const STORE = 'market-options';
const DB_VERSION = 1;
const MAX_CACHED_LEAGUES = 4;

type StoredOptions = {
	storedAt: number;
	data: MarketOptions;
};

const memory = new Map<string, StoredOptions>();
let databasePromise: Promise<IDBDatabase> | null = null;

export const marketOptionsCacheKey = (realm: string, league?: string): string => `${realm}\0${league ?? ''}`;

const canUseIndexedDb = (): boolean => typeof indexedDB !== 'undefined';

const openDatabase = (): Promise<IDBDatabase> => {
	if (!databasePromise) {
		databasePromise = new Promise((resolve, reject) => {
			const request = indexedDB.open(DB_NAME, DB_VERSION);
			request.onupgradeneeded = () => {
				const database = request.result;
				if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => {
				databasePromise = null;
				reject(request.error ?? new Error('Failed to open market options cache'));
			};
		});
	}
	return databasePromise;
};

const runRequest = <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
	openDatabase().then(
		(database) =>
			new Promise<T>((resolve, reject) => {
				const transaction = database.transaction(STORE, mode);
				const request = run(transaction.objectStore(STORE));
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error ?? new Error('Market options cache request failed'));
			})
	);

const isQuotaError = (error: unknown): boolean => {
	if (!error || typeof error !== 'object') return false;
	const name = 'name' in error ? String(error.name) : '';
	const code = 'code' in error ? error.code : undefined;
	return name === 'QuotaExceededError' || code === 22;
};

const trimMemory = (): void => {
	while (memory.size > MAX_CACHED_LEAGUES) {
		let oldestKey: string | undefined;
		let oldestAt = Infinity;
		for (const [key, entry] of memory) {
			if (entry.storedAt < oldestAt) {
				oldestAt = entry.storedAt;
				oldestKey = key;
			}
		}
		if (oldestKey == null) break;
		memory.delete(oldestKey);
	}
};

const readStoredEntries = (): Promise<{ key: string; storedAt: number }[]> =>
	openDatabase().then(
		(database) =>
			new Promise((resolve, reject) => {
				const request = database.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
				const entries: { key: string; storedAt: number }[] = [];
				request.onsuccess = () => {
					const cursor = request.result;
					if (!cursor) {
						resolve(entries);
						return;
					}
					const value = cursor.value as StoredOptions | undefined;
					entries.push({ key: String(cursor.key), storedAt: value?.storedAt ?? 0 });
					cursor.continue();
				};
				request.onerror = () => reject(request.error ?? new Error('Market options cache request failed'));
			})
	);

const trimDatabase = async (): Promise<void> => {
	const entries = await readStoredEntries();
	if (entries.length <= MAX_CACHED_LEAGUES) return;

	const extra = entries
		.sort((a, b) => a.storedAt - b.storedAt)
		.slice(0, entries.length - MAX_CACHED_LEAGUES);
	await Promise.all(extra.map((entry) => runRequest('readwrite', (store) => store.delete(entry.key))));
};

const cloneOptions = (data: MarketOptions): MarketOptions => structuredClone(data);

export const readMarketOptionsMemory = (key: string): MarketOptions | null => {
	const data = memory.get(key)?.data;
	return data ? cloneOptions(data) : null;
};

export const readMarketOptionsCache = async (key: string): Promise<MarketOptions | null> => {
	const cached = memory.get(key);
	if (cached) return cloneOptions(cached.data);
	if (!canUseIndexedDb()) return null;

	try {
		const stored = await runRequest<StoredOptions | undefined>('readonly', (store) => store.get(key));
		if (!stored?.data) return null;
		memory.set(key, stored);
		trimMemory();
		return cloneOptions(stored.data);
	} catch {
		return null;
	}
};

export const writeMarketOptionsCache = async (key: string, data: MarketOptions): Promise<void> => {
	const entry: StoredOptions = { storedAt: Date.now(), data: cloneOptions(data) };
	memory.set(key, entry);
	trimMemory();
	if (!canUseIndexedDb()) return;

	try {
		await runRequest('readwrite', (store) => store.put(entry, key));
		await trimDatabase();
	} catch (error) {
		if (!isQuotaError(error)) return;
		try {
			await trimDatabase();
			await runRequest('readwrite', (store) => store.put(entry, key));
		} catch {
			return;
		}
	}
};
