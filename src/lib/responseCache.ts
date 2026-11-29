const MAX_ENTRIES = 200;

export const remember = <T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> => {
	const hit = cache.get(key);
	if (hit) return hit;

	const pending = load().then(
		(value) => value,
		(error: unknown) => {
			cache.delete(key);
			throw error;
		}
	);
	cache.set(key, pending);
	while (cache.size > MAX_ENTRIES) {
		const oldest = cache.keys().next().value;
		if (oldest == null || oldest === key) break;
		cache.delete(oldest);
	}
	return pending;
};
