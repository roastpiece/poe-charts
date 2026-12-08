import { isSpanContextValid, trace } from '@opentelemetry/api';

const levels = { debug: 10, info: 20, warn: 30, error: 40 } as const;
type Level = keyof typeof levels;
type LogValue = string | number | boolean | null | undefined | LogValue[] | { [key: string]: LogValue };
type Fields = Record<string, LogValue>;
type WriteLog = (event: string, message: string, fields?: Fields) => void;

const maxPendingBytes = 1024 * 1024;
const encoder = new TextEncoder();
const pending: Uint8Array[] = [];
let pendingBytes = 0;
let writing = false;
let stdoutFailed = false;
let stdout: ReturnType<typeof Bun.stdout.writer> | undefined;

async function writePending(): Promise<void> {
	writing = true;
	try {
		stdout ??= Bun.stdout.writer({ highWaterMark: maxPendingBytes + 1 });
		stdout.ref();
		for (let line = pending.shift(); line; line = pending.shift()) {
			stdout.write(line);
			await stdout.flush();
			pendingBytes -= line.byteLength;
		}
	} catch {
		stdoutFailed = true;
		pending.length = 0;
		pendingBytes = 0;
	} finally {
		stdout?.unref();
		writing = false;
	}
}

function enqueue(line: Uint8Array): void {
	if (stdoutFailed || pendingBytes + line.byteLength > maxPendingBytes) return;
	pending.push(line);
	pendingBytes += line.byteLength;
	if (!writing) void writePending();
}

export function createLogger(component: string): Record<Level, WriteLog> {
	const write = (level: Level): WriteLog => (event, message, fields) => {
		const configured = Bun.env.LOG_LEVEL?.trim().toLowerCase();
		const threshold = configured && Object.hasOwn(levels, configured) ? levels[configured as Level] : levels.info;
		if (levels[level] < threshold) return;

		const span = trace.getActiveSpan()?.spanContext();
		const correlation = span && isSpanContextValid(span) ? { traceId: span.traceId, spanId: span.spanId } : {};
		const record = {
			...fields,
			...correlation,
			timestamp: new Date().toISOString(),
			level,
			service: Bun.env.OTEL_SERVICE_NAME?.trim() || 'poe-charts',
			component,
			event,
			message
		};
		enqueue(encoder.encode(JSON.stringify(record) + '\n'));
	};

	return { debug: write('debug'), info: write('info'), warn: write('warn'), error: write('error') };
}

export function errorFields(error: unknown): Fields {
	if (!(error instanceof Error)) return { errorType: 'NonErrorThrown' };

	const code = 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(error.code)
		? error.code
		: undefined;
	const frames = error.stack?.split('\n').slice(error.message.split('\n').length)
		.filter((line) => /^\s+at /.test(line)).join('\n');
	return {
		errorType: /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(error.name) ? error.name : 'Error',
		errorCode: code,
		stack: frames || undefined,
	};
}
