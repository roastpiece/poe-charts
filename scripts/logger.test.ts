import { expect, test } from 'bun:test';
const bun = Bun.argv[0];
const decoder = new TextDecoder();

function runLogger(script: string, level = '') {
	const result = Bun.spawnSync([bun, '--eval', script], {
		env: { LOG_LEVEL: level, OTEL_SERVICE_NAME: '' }
	});
	expect(result.exitCode).toBe(0);
	expect(decoder.decode(result.stderr)).toBe('');
	return decoder.decode(result.stdout).trimEnd().split('\n').map((line) => JSON.parse(line));
}

const writeLogs = `
	import { createLogger, errorFields } from './src/lib/common/logger.ts';
	const log = createLogger('test');
	log.debug('test.debug', 'Debug detail');
	log.info('test.started', 'Line one\\nLine two', { realm: 'pc', count: 2 });
	log.error('test.failed', 'Operation failed',
		errorFields(Object.assign(new Error('sensitive-input'), { code: 'ECONNREFUSED', detail: 'private' })));
`;

test('logs JSON lines to stdout and includes safe error details', () => {
	const [info, error, ...extra] = runLogger(writeLogs, 'invalid');
	expect(extra.length).toBe(0);
	expect(new Date(info.timestamp).toISOString()).toBe(info.timestamp);
	expect({ ...info, timestamp: undefined }).toEqual({
		timestamp: undefined,
		level: 'info',
		service: 'poe-charts',
		component: 'test',
		event: 'test.started',
		message: 'Line one\nLine two',
		realm: 'pc',
		count: 2
	});
	expect(error.errorType).toBe('Error');
	expect(error.errorCode).toBe('ECONNREFUSED');
	expect(JSON.stringify(error)).not.toMatch(/sensitive-input|private/);
});

test('honors the configured minimum level', () => {
	expect(runLogger(writeLogs, 'warn').map(({ level }) => level)).toEqual(['error']);
	expect(runLogger(writeLogs, 'debug').map(({ level }) => level)).toEqual(['debug', 'info', 'error']);
});

test('adds active OpenTelemetry span identifiers', () => {
	const [record] = runLogger(`
		import { context, trace } from '@opentelemetry/api';
		import { createLogger } from './src/lib/common/logger.ts';
		const span = { traceId: '1'.repeat(32), spanId: '2'.repeat(16), traceFlags: 1 };
		const active = trace.setSpanContext(context.active(), span);
		context.setGlobalContextManager({ active: () => active });
		createLogger('test').info('test.traced', 'Traced event');
	`);
	expect(record.traceId).toBe('1'.repeat(32));
	expect(record.spanId).toBe('2'.repeat(16));
});

test('CLI usage errors use stdout and set a failing exit status', () => {
	const result = Bun.spawnSync([bun, 'scripts/downloadBatch.ts', 'invalid', '3600']);
	expect(result.exitCode).toBe(1);
	expect(decoder.decode(result.stderr)).toBe('');
	const record = JSON.parse(decoder.decode(result.stdout));
	expect(record.level).toBe('error');
	expect(record.event).toBe('command.invalid_usage');
	expect(record.message).toMatch(/Usage: bun scripts\/downloadBatch\.ts/);
});

test('a stalled stdout leaves the event loop responsive and the log queue bounded', async () => {
	const ready = Promise.withResolvers<unknown>();
	const child = Bun.spawn([bun, '--eval', `
		import { createLogger } from './src/lib/common/logger.ts';
		const log = createLogger('test');
		for (let i = 0; i < 256; i++) log.info('test.queue', 'x'.repeat(16384), { index: i });
		process.once('message', () => process.disconnect());
		setTimeout(() => process.send('responsive'), 100);
	`], {
		stdout: 'pipe',
		stderr: 'inherit',
		env: { LOG_LEVEL: 'info' },
		ipc: ready.resolve,
		timeout: 4000
	});

	try {
		const message = await Promise.race([ready.promise, child.exited]);
		expect(message).toBe('responsive');
		child.send('drain');
		const bytes = await new Response(child.stdout).bytes();
		expect(await child.exited).toBe(0);
		expect(bytes.byteLength).toBeLessThanOrEqual(1024 * 1024);
		const lines = decoder.decode(bytes).trimEnd().split('\n');
		expect(lines.length).toBeGreaterThan(1);
		expect(lines.length).toBeLessThan(256);
		lines.forEach((line, index) => expect(JSON.parse(line).index).toBe(index));
	} finally {
		if (child.exitCode === null) child.kill();
	}
}, 5000);

test('logging tolerates a closed stdout pipe', async () => {
	const child = Bun.spawn([bun, '--eval', `
		import { createLogger } from './src/lib/common/logger.ts';
		await Bun.sleep(100);
		const log = createLogger('test');
		log.info('test.closed', 'Stdout is closed');
	`], { stdout: 'pipe', stderr: 'pipe', timeout: 3000 });

	await child.stdout.cancel();
	expect(await child.exited).toBe(0);
	expect(await new Response(child.stderr).text()).toBe('');
});
