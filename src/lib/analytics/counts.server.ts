import { getPool } from '#lib/common/db/pool.ts';

const increment = `INSERT INTO analytics_daily_counts (day, page, base_item, quote_item, count)
	SELECT (statement_timestamp() AT TIME ZONE 'UTC')::date, $1, $2, $3, 1`;

const onConflict = `ON CONFLICT (day, page, base_item, quote_item)
	DO UPDATE SET count = analytics_daily_counts.count + 1`;

export async function countOverview(): Promise<void> {
	try {
		await getPool().query(
			`WITH expired AS (
				DELETE FROM analytics_chart_retries WHERE expires_at <= statement_timestamp()
			)
			${increment} ${onConflict}`,
			['overview', '', '']
		);
	} catch {
		console.warn('Could not record aggregate overview count');
	}
}

export async function countChart(base: string, quote: string, retryKey: string): Promise<void> {
	try {
		await getPool().query(
			`WITH expired AS (
				DELETE FROM analytics_chart_retries
				WHERE expires_at <= statement_timestamp() AND retry_key <> $4
			), claimed AS (
				INSERT INTO analytics_chart_retries (retry_key, expires_at)
				VALUES ($4, statement_timestamp() + interval '24 hours')
				ON CONFLICT (retry_key) DO UPDATE SET expires_at = EXCLUDED.expires_at
				WHERE analytics_chart_retries.expires_at <= statement_timestamp()
				RETURNING retry_key
			)
			${increment} FROM claimed ${onConflict}`,
			['chart', base, quote, retryKey]
		);
	} catch {
		console.warn('Could not record aggregate chart count');
	}
}
