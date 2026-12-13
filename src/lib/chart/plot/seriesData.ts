import type { Time } from 'lightweight-charts';

function samePoint<T extends { time: Time }>(previous: T, next: T): boolean {
	if (previous === next) return true;
	for (const key in previous) if (previous[key] !== next[key]) return false;
	for (const key in next) if (next[key] !== previous[key]) return false;
	return true;
}

export function createSeriesDataUpdater<T extends { time: Time }>(series: {
	setData: (data: T[]) => void;
	update: (point: T) => void;
}) {
	let previous: T[] = [];
	return (data: T[]) => {
		if (data === previous) return;
		let changed = 0;
		const sharedLength = Math.min(previous.length, data.length);
		while (changed < sharedLength && samePoint(previous[changed], data[changed])) changed++;
		if (changed === previous.length && changed === data.length) return;

		const append = changed === previous.length;
		const replaceLast = changed === previous.length - 1 && data[changed]?.time === previous[changed].time;
		if (previous.length && data.length >= previous.length && (append || replaceLast)) {
			for (let index = changed; index < data.length; index++) series.update(data[index]);
		} else {
			series.setData(data);
		}
		previous = data;
	};
}
