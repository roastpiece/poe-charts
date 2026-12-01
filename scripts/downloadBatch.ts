import { closePool } from '../src/lib/common/db/pool.ts';
import { downloadBatchedData } from '../src/lib/common/downloader/batch.ts';
import { isRealm, type Realm } from '../src/lib/common/realm.ts';

const usage = 'Usage: node scripts/downloadBatch.ts <start_id> <end_id> [batch_size|realm] [realm]';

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

const args = process.argv.slice(2);

try {
	if (args.length < 2 || args.length > 4) throw new Error(usage);

	const startId = parseArg(args[0], 'start_id');
	const endId = parseArg(args[1], 'end_id');
	let batchSize: number | null = null;
	let realm: Realm = 'pc';

	const third = args[2];
	const fourth = args[3];
	if (third != null && isRealm(third)) {
		if (fourth != null) throw new Error(usage);
		realm = third;
	} else if (third != null) {
		batchSize = parseArg(third, 'batch_size');
		if (fourth != null) {
			if (!isRealm(fourth)) throw new Error(`realm must be pc or poe2. ${usage}`);
			realm = fourth;
		}
	}

	await downloadBatchedData({
		realm,
		startId,
		endId,
		batchSize,
		state: 'batch_sync_state'
	});
	console.log('Done.');
} finally {
	await closePool();
}
