import { SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import { SQL } from 'bun';

const tracer = trace.getTracer('poe-charts');
let pool: SQL | null = null;
let databaseUrl: string | undefined;

export const configurePool = (url: string | undefined): void => {
	databaseUrl = url;
};

export const getPool = (): SQL => {
	if (pool) return pool;

	const url = databaseUrl ?? Bun.env.DATABASE_URL;
	if (!url) {
		throw new Error('DATABASE_URL is not set. Copy .env.example to .env or export DATABASE_URL.');
	}

	pool = new SQL({ adapter: 'postgres', url, max: 10, idleTimeout: 10 });
	return pool;
};

export const closePool = async (): Promise<void> => {
	if (!pool) return;
	const current = pool;
	pool = null;
	await current.close();
};

// SQL text is authored by the app. Request values always use PostgreSQL's positional bindings.
export async function query<Row = Record<string, unknown>>(
	statement: string,
	values: unknown[] = [],
	client: SQL = getPool()
): Promise<Row[] & SQL.ResultMetadata> {
	if (!trace.getActiveSpan()?.isRecording()) return client.unsafe<Row[]>(statement, values);

	const operation = statement.trimStart().split(/\s/, 1)[0].toUpperCase();
	return tracer.startActiveSpan(
		'postgresql ' + operation,
		{ kind: SpanKind.CLIENT, attributes: { 'db.system.name': 'postgresql', 'db.operation.name': operation } },
		async (span) => {
			try {
				return await client.unsafe<Row[]>(statement, values);
			} catch (error) {
				span.setStatus({ code: SpanStatusCode.ERROR });
				throw error;
			} finally {
				span.end();
			}
		}
	);
}
