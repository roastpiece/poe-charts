import { closePool } from '../src/lib/db/pool.ts';
import { applySchema } from '../src/lib/db/schema.ts';
import { downloadBatchedData } from '../src/lib/downloader/batch.ts';

const usage = 'Usage: node scripts/downloadBatch.ts <start_id> <end_id> <batch_size>';

function parseArg(value: string | undefined, name: string): number {
	if (value == null || !/^\d+$/.test(value)) {
		throw new Error(`${name} must be a non-negative integer. ${usage}`);
	}
	const parsed = Number(value);
	if (!Number.isSafeInteger(parsed)) {
		throw new Error(`${name} is too large. ${usage}`);
	}
	return parsed;
}

const [startArg, endArg, batchArg] = process.argv.slice(2);

try {
	const startId = parseArg(startArg, 'start_id');
	const endId = parseArg(endArg, 'end_id');
	const batchSize = parseArg(batchArg, 'batch_size');

	await applySchema();
	await downloadBatchedData(batchSize, startId, endId);
	console.log('Done.');
} finally {
	await closePool();
}
