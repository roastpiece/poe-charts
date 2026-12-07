import { closePool } from '../src/lib/common/db/pool.ts';
import { downloadBatchedData } from '../src/lib/common/downloader/batch.ts';
import { isRealm, type Realm } from '../src/lib/common/realm.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { CommandUsageError, runCommand } from './runCommand.ts';

const log = createLogger('download_batch');

const usage = 'Usage: node scripts/downloadBatch.ts <start_id> <end_id> [batch_size|realm] [realm]';

function parseArg(value: string | undefined, name: string): number {
	if (value == null || !/^\d+$/.test(value)) {
		throw new CommandUsageError(`${name} must be a non-negative integer. ${usage}`);
	}
	const parsed = Number(value);
	if (!Number.isSafeInteger(parsed)) {
		throw new CommandUsageError(`${name} is too large. ${usage}`);
	}
	return parsed;
}

await runCommand(log, async () => {
	const args = process.argv.slice(2);

	try {
		if (args.length < 2 || args.length > 4) throw new CommandUsageError(usage);

		const startId = parseArg(args[0], 'start_id');
		const endId = parseArg(args[1], 'end_id');
		let batchSize: number | null = null;
		let realm: Realm = 'pc';

		const third = args[2];
		const fourth = args[3];
		if (third != null && isRealm(third)) {
			if (fourth != null) throw new CommandUsageError(usage);
			realm = third;
		} else if (third != null) {
			batchSize = parseArg(third, 'batch_size');
			if (fourth != null) {
				if (!isRealm(fourth)) throw new CommandUsageError(`realm must be pc or poe2. ${usage}`);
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
		log.info('download.completed', 'Batch download completed', { realm, startId, endId });
	} finally {
		await closePool();
	}
});
