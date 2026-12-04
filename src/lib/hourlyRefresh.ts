const HOUR_MS = 60 * 60 * 1000;
const WINDOW_START_MS = 30_000;
const WINDOW_END_MS = 60_000;

export function startHourlyRefresh(refresh: () => void): () => void {
	let refreshedBoundary: number | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let hiddenAt = document.hidden ? Date.now() : undefined;

	const schedule = () => {
		const now = Date.now();
		const hour = Math.floor(now / HOUR_MS) * HOUR_MS;
		const windowHour = refreshedBoundary === hour + WINDOW_START_MS || now >= hour + WINDOW_END_MS ? hour + HOUR_MS : hour;
		const earliest = Math.max(now, windowHour + WINDOW_START_MS);
		const target = earliest + Math.random() * (windowHour + WINDOW_END_MS - earliest);

		timer = setTimeout(() => {
			if (document.hidden) return;
			refreshedBoundary = windowHour + WINDOW_START_MS;
			refresh();
			schedule();
		}, Math.ceil(target - now));
	};

	const onVisibilityChange = () => {
		clearTimeout(timer);
		const now = Date.now();
		if (document.hidden) {
			hiddenAt ??= now;
			return;
		}

		const boundary = Math.floor((now - WINDOW_START_MS) / HOUR_MS) * HOUR_MS + WINDOW_START_MS;
		const catchUp = hiddenAt !== undefined && hiddenAt < boundary;
		hiddenAt = undefined;
		if (catchUp && refreshedBoundary !== boundary) {
			refreshedBoundary = boundary;
			refresh();
		}
		schedule();
	};

	document.addEventListener('visibilitychange', onVisibilityChange);
	if (!document.hidden) schedule();

	return () => {
		clearTimeout(timer);
		document.removeEventListener('visibilitychange', onVisibilityChange);
	};
}
