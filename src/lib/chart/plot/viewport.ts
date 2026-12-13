import type { ITimeScaleApi, LogicalRange, Time } from 'lightweight-charts';

type TimeViewport = Pick<ITimeScaleApi<Time>, 'getVisibleLogicalRange' | 'getVisibleRange' | 'coordinateToTime'
	| 'width' | 'timeToIndex' | 'setVisibleLogicalRange'>;

export function preserveTimeViewport(scale: TimeViewport) {
	const range = scale.getVisibleLogicalRange();
	const times = scale.getVisibleRange();
	if (!range || !times) return () => {};
	const anchors = [scale.coordinateToTime(scale.width() / 2), times.from, times.to].flatMap((time) => {
		const index = time === null ? null : scale.timeToIndex(time);
		return time === null || index === null ? [] : [{ time, index }];
	});

	return () => {
		for (const { time, index } of anchors) {
			const next = scale.timeToIndex(time);
			if (next === null) continue;
			const offset = next - index;
			const restored = { from: range.from + offset, to: range.to + offset } as LogicalRange;
			const current = scale.getVisibleLogicalRange();
			if (!current || Math.abs(restored.from - current.from) > 0.001 || Math.abs(restored.to - current.to) > 0.001) {
				scale.setVisibleLogicalRange(restored);
			}
			return;
		}
	};
}
