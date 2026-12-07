import { refreshLeaderboard } from '../src/lib/common/db/overview.ts';
import { closePool } from '../src/lib/common/db/pool.ts';
import { isRealm, type Realm } from '../src/lib/common/realm.ts';

const usage = 'Usage: node scripts/refreshLeaderboard.ts [pc|poe2|all]';

const arg = process.argv[2];
let realms: Realm[];
if (arg == null || arg === 'pc') realms = ['pc'];
else if (arg === 'poe2') realms = ['poe2'];
else if (arg === 'all') realms = ['pc', 'poe2'];
else if (isRealm(arg)) realms = [arg];
else throw new Error(usage);

if (process.argv.length > 3) throw new Error(usage);

try {
	for (const realm of realms) {
		console.log(`${realm}: Refreshing leaderboard...`);
		await refreshLeaderboard(realm);
		console.log(`${realm}: Done.`);
	}
	console.log('Done.');
} finally {
	await closePool();
}
