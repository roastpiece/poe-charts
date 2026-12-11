import { isRealm, type Realm } from '#lib/common/realm.ts';
import { CommandUsageError } from './runCommand.ts';

function nextRunAt(now: Date) {
	const next = new Date(now);
	next.setUTCMinutes(0, 10, 0);
	if (next.getTime() <= now.getTime()) {
		next.setUTCHours(next.getUTCHours() + 1);
	}
	return next;
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

let child: Bun.Subprocess | null = null;

function shutdown() {
	if (child) child.kill('SIGTERM');
	process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

async function runOnce(realms: Realm | 'all') {
	console.log('updateCache: starting');
	let code = 1;
	try {
		child = Bun.spawn(['bun', './scripts/updateCache.ts', realms], {
			stdio: ['inherit', 'inherit', 'inherit']
		});
		const exitCode = await child.exited;
		code = child.signalCode ? 1 : (exitCode ?? 1);
	} catch (err) {
		console.error(`updateCache: child process failed: ${err instanceof Error ? err.message : String(err)}`);
	} finally {
		child = null;
	}
	console.log(`updateCache: exited ${code}`);
}

const usage = 'Usage: bun scripts/updateCacheHourly.ts [pc|poe2|all]';

async function main() {
	const realms = Bun.argv[2] ?? 'pc';
	if (Bun.argv.length > 3 || (realms !== 'all' && !isRealm(realms))) {
		throw new CommandUsageError(usage);
	}

	for (;;) {
		await runOnce(realms);
		const next = nextRunAt(new Date());
		console.log(`updateCache: sleeping until ${next.toISOString()}`);
		await sleep(next.getTime() - Date.now());
	}
}

main();
