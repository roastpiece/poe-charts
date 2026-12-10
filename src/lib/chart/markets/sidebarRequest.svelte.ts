import { untrack } from 'svelte';

type Request<T> = {
	key: string;
	load: (refresh: boolean) => Promise<T>;
};

export function sidebarRequest<T>(readRequest: () => Request<T> | undefined) {
	let result = $state.raw<{ key: string; data: T }>();
	let error = $state.raw<{ key: string; attempt: number }>();
	let retry = $state(0);
	const request = $derived(readRequest());

	function run(current: Request<T>, attempt: number) {
		let cancelled = false;
		void current.load(attempt > 0).then(
			(data) => { if (!cancelled) result = { key: current.key, data }; },
			() => { if (!cancelled) error = { key: current.key, attempt }; }
		);
		return () => { cancelled = true; };
	}

	$effect(() => {
		const current = request;
		const attempt = retry;
		if (current) return untrack(() => run(current, attempt));
	});

	return {
		get data() { return result?.key === request?.key ? result?.data : undefined; },
		get latestData() { return result?.data; },
		get failed() {
			return error !== undefined && error.key === request?.key && error.attempt === retry && result?.key !== request?.key;
		},
		retry() { retry += 1; }
	};
}
