import { write } from 'node:fs';
import process from 'node:process';
import { isSpanContextValid, trace } from '@opentelemetry/api';

const levels = { debug: 10, info: 20, warn: 30, error: 40 } as const;
type Level = keyof typeof levels;
type LogValue = string | number | boolean | null | undefined | LogValue[] | { [key: string]: LogValue };
type Fields = Record<string, LogValue>;
type WriteLog = (event: string, message: string, fields?: Fields) => void;

const maxPendingBytes = 1024 * 1024;
const pending: Buffer[] = [];
let pendingBytes = 0;
let writing = false;
let stdoutFailed = false;

// Node's stdout stream can write synchronously to files and terminals.
// Keep a single asynchronous write in flight and cap memory when stdout stalls.
function writePending(): void {
	const line = pending.shift();
	if (!line) {
		writing = false;
		return;
	}

	writing = true;
	let offset = 0;
	const writeLine = (): void => {
		write(1, line, offset, line.length - offset, null, (error, written) => {
			if (error?.code === 'EAGAIN' || error?.code === 'EWOULDBLOCK' || error?.code === 'EINTR') {
				setTimeout(writeLine, 10);
				return;
			}
			if (error) {
				stdoutFailed = true;
				pending.length = 0;
				pendingBytes = 0;
				writing = false;
				return;
			}
			offset += written;
			if (offset < line.length) {
				writeLine();
				return;
			}
			pendingBytes -= line.length;
			writePending();
		});
	};
	writeLine();
}

function enqueue(line: Buffer): void {
	if (stdoutFailed || pendingBytes + line.length > maxPendingBytes) return;
	pending.push(line);
	pendingBytes += line.length;
	if (!writing) writePending();
}

export function createLogger(component: string): Record<Level, WriteLog> {
	const write = (level: Level): WriteLog => (event, message, fields) => {
		const configured = process.env.LOG_LEVEL?.trim().toLowerCase();
		const threshold = configured && Object.hasOwn(levels, configured) ? levels[configured as Level] : levels.info;
		if (levels[level] < threshold) return;

		const span = trace.getActiveSpan()?.spanContext();
		const correlation = span && isSpanContextValid(span) ? { traceId: span.traceId, spanId: span.spanId } : {};
		const record = {
			...fields,
			...correlation,
			timestamp: new Date().toISOString(),
			level,
			service: process.env.OTEL_SERVICE_NAME?.trim() || 'poe-charts',
			component,
			event,
			message
		};
		enqueue(Buffer.from(JSON.stringify(record) + '\n'));
	};

	return { debug: write('debug'), info: write('info'), warn: write('warn'), error: write('error') };
}

export function errorFields(error: unknown): Fields {
	if (!(error instanceof Error)) return { errorType: 'NonErrorThrown' };

	const code = 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(error.code)
		? error.code
		: undefined;
	return {
		errorType: /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(error.name) ? error.name : 'Error',
		errorCode: code,
		stack: error.stack,
	};
}
