import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';

function runLogger(script: string, level = '') {
	const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script], {
		encoding: 'utf8',
		env: { ...process.env, LOG_LEVEL: level, OTEL_SERVICE_NAME: '' }
	});
	assert.equal(result.status, 0, result.stderr);
	assert.equal(result.stderr, '');
	return result.stdout.trimEnd().split('\n').map((line) => JSON.parse(line));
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
	assert.equal(extra.length, 0);
	assert.equal(new Date(info.timestamp).toISOString(), info.timestamp);
	assert.deepEqual({ ...info, timestamp: undefined }, {
		timestamp: undefined,
		level: 'info',
		service: 'poe-charts',
		component: 'test',
		event: 'test.started',
		message: 'Line one\nLine two',
		realm: 'pc',
		count: 2
	});
	assert.equal(error.errorType, 'Error');
	assert.equal(error.errorCode, 'ECONNREFUSED');
	assert.doesNotMatch(JSON.stringify(error), /sensitive-input|private/);
});

test('honors the configured minimum level', () => {
	assert.deepEqual(runLogger(writeLogs, 'warn').map(({ level }) => level), ['error']);
	assert.deepEqual(runLogger(writeLogs, 'debug').map(({ level }) => level), ['debug', 'info', 'error']);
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
	assert.equal(record.traceId, '1'.repeat(32));
	assert.equal(record.spanId, '2'.repeat(16));
});

test('CLI usage errors use stdout and set a failing exit status', () => {
	const result = spawnSync(process.execPath, ['scripts/downloadBatch.ts', 'invalid', '3600'], { encoding: 'utf8' });
	assert.equal(result.status, 1);
	assert.equal(result.stderr, '');
	const record = JSON.parse(result.stdout);
	assert.equal(record.level, 'error');
	assert.equal(record.event, 'command.invalid_usage');
	assert.match(record.message, /Usage: node scripts\/downloadBatch\.ts/);
});

test('a stalled stdout leaves the event loop responsive and the log queue bounded', { timeout: 5000 }, async (t) => {
	const child = spawn(process.execPath, ['--input-type=module', '--eval', `
		import { createLogger } from './src/lib/common/logger.ts';
		const log = createLogger('test');
		for (let i = 0; i < 256; i++) log.info('test.queue', 'x'.repeat(16384), { index: i });
		setTimeout(() => {
			process.send('responsive');
			process.disconnect();
		}, 100);
	`], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'], env: { ...process.env, LOG_LEVEL: 'info' } });
	t.after(() => { if (child.exitCode === null) child.kill(); });
	const closed = once(child, 'close');

	const [message] = await once(child, 'message', { signal: AbortSignal.timeout(3000) });
	assert.equal(message, 'responsive');

	let output = '';
	child.stdout!.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
	const [exitCode] = await closed;
	assert.equal(exitCode, 0);
	assert.ok(Buffer.byteLength(output) <= 1024 * 1024);
	const lines = output.trimEnd().split('\n');
	assert.ok(lines.length > 1 && lines.length < 256);
	lines.forEach((line, index) => assert.equal(JSON.parse(line).index, index));
});
