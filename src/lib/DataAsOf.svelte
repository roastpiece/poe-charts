<script lang="ts">
	let { ts = null, align = 'start' }: { ts?: number | null; align?: 'start' | 'end' } = $props();

	const formatLatestPoint = (tsSeconds: number, nowMs = Date.now()): string => {
		const date = new Date(tsSeconds * 1000);
		const dateLabel = new Intl.DateTimeFormat(undefined, {
			day: '2-digit',
			month: '2-digit',
			year: '2-digit'
		}).format(date);
		const timeLabel = new Intl.DateTimeFormat(undefined, {
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		}).format(date);
		const deltaSeconds = Math.round(nowMs / 1000) - tsSeconds;
		const abs = Math.abs(deltaSeconds);
		const direction = deltaSeconds >= 0 ? -1 : 1;
		const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' });
		const ago =
			abs < 60
				? relative.format(direction * abs, 'second')
				: abs < 3600
					? relative.format(direction * Math.floor(abs / 60), 'minute')
					: abs < 86_400
						? relative.format(direction * Math.floor(abs / 3600), 'hour')
						: relative.format(direction * Math.floor(abs / 86_400), 'day');
		return `${dateLabel} ${timeLabel} (${ago})`;
	};

	let latestLabel = $state('');

	$effect(() => {
		if (ts == null) {
			latestLabel = '';
			return;
		}
		const current = ts;
		const update = () => {
			latestLabel = formatLatestPoint(current);
		};
		update();
		const id = setInterval(update, 30_000);
		return () => clearInterval(id);
	});
</script>

<div class="data-as-of" class:end={align === 'end'}>
	{#if latestLabel}
		<p class="as-of">{latestLabel}</p>
	{/if}
	<p class="hint">GGG's API serves data that is at least 1 hour old.</p>
	<p class="hint">PoE Charts is not affiliated with or endorsed by Grinding Gear Games.</p>
</div>

<style>
	.data-as-of {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}

	.data-as-of.end {
		align-items: flex-end;
		text-align: right;
	}

	p {
		margin: 0;
		font-size: 0.74rem;
		line-height: 1.35;
		color: #89a7d2;
	}

	.as-of {
		font-size: 0.84rem;
		font-variant-numeric: tabular-nums;
		color: #e2e8f0;
	}
</style>
