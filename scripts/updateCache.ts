import { closePool } from '../src/lib/common/db/pool.ts';
import { downloadLatestData } from '../src/lib/common/downloader/downloader.ts';
import { isRealm, type Realm } from '../src/lib/common/realm.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { CommandUsageError, runCommand } from './runCommand.ts';

const log = createLogger('update_cache');

const usage = 'Usage: node scripts/updateCache.ts [pc|poe2|all]';

await runCommand(log, async () => {
	const arg = process.argv[2];
	let realms: Realm[];
	if (arg == null || arg === 'pc') realms = ['pc'];
	else if (arg === 'poe2') realms = ['poe2'];
	else if (arg === 'all') realms = ['pc', 'poe2'];
	else if (isRealm(arg)) realms = [arg];
	else throw new CommandUsageError(usage);

	if (process.argv.length > 3) throw new CommandUsageError(usage);

	try {
		await Promise.all(realms.map(async (realm) => {
			log.info('download.started', 'Downloading latest exchange data', { realm });
			await downloadLatestData(realm);
			log.info('download.realm_completed', 'Finished realm', { realm });
		}));
		log.info('download.completed', 'Command completed', { realms });
	} finally {
		await closePool();
	}
});
