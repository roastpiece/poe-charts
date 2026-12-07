import { refreshRealm } from '../src/lib/common/db/refresh.ts';
import { closePool } from '../src/lib/common/db/pool.ts';
import { isRealm, type Realm } from '../src/lib/common/realm.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { CommandUsageError, runCommand } from './runCommand.ts';

const log = createLogger('refresh_database');

const usage = 'Usage: node scripts/refreshDatabase.ts [pc|poe2|all]';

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
		for (const realm of realms) {
			log.info('refresh.started', 'Refreshing database', { realm });
			await refreshRealm(realm);
			log.info('refresh.realm_completed', 'Finished realm', { realm });
		}
		log.info('refresh.completed', 'Command completed', { realms });
	} finally {
		await closePool();
	}
});
