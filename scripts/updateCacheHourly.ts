import { isRealm } from "#lib/common/realm.ts";
import { CommandUsageError } from "./runCommand";

function msUntilNextRun() {
    const now = new Date();
    const next = new Date(now);
    next.setMinutes(0, 0, 0);
    next.setSeconds(10);
    if (next.getTime() <= now.getTime()) {
        next.setHours(next.getHours() + 1);
    }
    return next.getTime() - now.getTime();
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

async function runScript(label: string, script: string, realms: string) {
    console.log(`${label}: starting`);
    let code = 1;
    try {
        child = Bun.spawn(['bun', script, realms], {
            stdio: ['inherit', 'inherit', 'inherit'],
        });
        const exitCode = await child.exited;
        code = child.signalCode ? 1 : (exitCode ?? 1);
    } catch (err) {
        console.error(`${label}: child process failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
        child = null;
    }
    console.log(`${label}: exited ${code}`);
    return code;
}

async function runOnce(realms: string) {
    const updateCode = await runScript('updateCache', './scripts/updateCache.ts', realms);
    if (updateCode !== 0) return;
    await runScript('refreshDatabase', './scripts/refreshDatabase.ts', realms);
}

const usage = 'Usage: bun scripts/updateCacheHourly.ts [pc|poe2|all]';

async function main() {
    const arg = Bun.argv[2];

    let realms: string;
    if (arg == null) realms = 'pc';
    else if (isRealm(arg)) realms = arg;
    else throw new CommandUsageError(usage);

    if (Bun.argv.length > 3) throw new CommandUsageError(usage);
    await runOnce(realms);
    for (; ;) {
        const wait = msUntilNextRun();
        const nextAt = new Date(Date.now() + wait).toISOString();
        console.log(`updateCache: sleeping until ${nextAt}`);
        await sleep(wait);
        await runOnce(realms);
    }
}

main();