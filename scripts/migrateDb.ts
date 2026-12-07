import fs from 'node:fs/promises';
import path from 'node:path';
import { runner } from 'node-pg-migrate';
import pg from 'pg';
import '../src/lib/common/db/pool.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { CommandUsageError, runCommand } from './runCommand.ts';

const log = createLogger('migrate_database');

const usage = 'Usage: node scripts/migrateDb.ts [up|down|status] [count]';

const MIGRATIONS_TABLE = 'pgmigrations';
const migrationsDir = path.join(import.meta.dirname, 'migrations');

type HistoryRow = {
	name: string;
	runOn: Date | string;
};

const getDatabaseUrl = (): string => {
	const url = process.env.DATABASE_URL;
	if (!url) throw new CommandUsageError('DATABASE_URL is not set. Copy .env.example to .env or export DATABASE_URL.');
	return url;
};

const withClient = async <T>(fn: (client: pg.Client) => Promise<T>): Promise<T> => {
	const client = new pg.Client({ connectionString: getDatabaseUrl() });
	await client.connect();
	try {
		return await fn(client);
	} finally {
		await client.end();
	}
};

const migrationPrefix = (name: string): number => {
	const prefix = /^(\d+)/.exec(name)?.[1];
	if (prefix == null) throw new Error(`Cannot determine numeric prefix for "${name}"`);
	const value = Number(prefix);
	if (!Number.isSafeInteger(value)) throw new Error(`Numeric prefix of "${name}" is too large`);
	return value;
};

const listMigrationNames = async (): Promise<string[]> => {
	let entries: string[];
	try {
		entries = await fs.readdir(migrationsDir);
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
		throw error;
	}

	const groups = new Map<string, { up: boolean; down: boolean; single: boolean }>();
	for (const file of entries) {
		if (file.startsWith('.') || !file.toLowerCase().endsWith('.sql')) continue;

		const stem = file.slice(0, -'.sql'.length);
		let id = stem;
		let kind: 'up' | 'down' | 'single' = 'single';
		if (stem.endsWith('.up')) {
			id = stem.slice(0, -'.up'.length);
			kind = 'up';
		} else if (stem.endsWith('.down')) {
			id = stem.slice(0, -'.down'.length);
			kind = 'down';
		}

		const group = groups.get(id) ?? { up: false, down: false, single: false };
		if (group[kind]) throw new Error(`Duplicate ${kind} SQL migration for ${id}`);
		group[kind] = true;
		groups.set(id, group);
	}

	const names: string[] = [];
	for (const [id, group] of groups) {
		if (group.single && (group.up || group.down)) {
			throw new Error(`Conflicting SQL migration files for ${id}: cannot mix .sql with .up/.down`);
		}
		if (group.down && !group.up) throw new Error(`Found .down.sql without matching .up.sql for ${id}`);
		names.push(id);
	}

	names.sort((a, b) => migrationPrefix(a) - migrationPrefix(b) || a.localeCompare(b));
	return names;
};

const loadHistory = async (): Promise<HistoryRow[]> => {
	return withClient(async (client) => {
		const table = await client.query<{ rel: string | null }>(
			`SELECT to_regclass('public.${MIGRATIONS_TABLE}') AS rel`
		);
		if (table.rows[0]?.rel == null) return [];

		const rows = await client.query<{ name: string; run_on: Date | string }>(
			`SELECT name, run_on FROM ${MIGRATIONS_TABLE} ORDER BY run_on, id`
		);
		return rows.rows.map((row) => ({ name: row.name, runOn: row.run_on }));
	});
};

const marketsExist = async (): Promise<boolean> => {
	return withClient(async (client) => {
		const result = await client.query<{ markets: string | null }>(
			`SELECT to_regclass('public.markets') AS markets`
		);
		return result.rows[0]?.markets != null;
	});
};

const formatRunOn = (runOn: Date | string): string => {
	return runOn instanceof Date ? runOn.toISOString() : String(runOn);
};

const printStatus = async (): Promise<void> => {
	const names = await listMigrationNames();
	const history = await loadHistory();
	if (names.length === 0 && history.length === 0) {
		log.info('migration.empty', 'No migrations found');
		return;
	}

	const defined = new Set(names);
	const recorded = new Set(history.map((row) => row.name));
	for (const row of history) {
		const status = defined.has(row.name) ? 'applied' : 'missing';
		log.info('migration.status', 'Migration status', { migration: row.name, status, runOn: formatRunOn(row.runOn) });
	}
	for (const name of names) {
		if (!recorded.has(name)) log.info('migration.status', 'Migration status', { migration: name, status: 'pending' });
	}
};

const parseCount = (value: string): number => {
	if (!/^[1-9]\d*$/.test(value)) {
		throw new CommandUsageError(`count must be a positive integer. ${usage}`);
	}
	const parsed = Number(value);
	if (!Number.isSafeInteger(parsed)) throw new CommandUsageError(`count is too large. ${usage}`);
	return parsed;
};

await runCommand(log, async () => {
	const migrationOptions = {
		databaseUrl: getDatabaseUrl(),
		dir: migrationsDir,
		migrationsTable: MIGRATIONS_TABLE,
		migrationLoaderStrategies: [{ extensions: ['.sql'], loader: 'sql' as const }],
		checkOrder: true,
		logger: {
			info: (message: string) => log.info('migration.progress', message),
			warn: () => log.warn('migration.warning', 'Migration runner reported a warning'),
			error: () => log.error('migration.error', 'Migration runner reported an error')
		}
	};

	const [command = 'up', countArg, extra] = process.argv.slice(2);
	if (command !== 'up' && command !== 'down' && command !== 'status') {
		throw new CommandUsageError(usage);
	}
	if (extra != null) throw new CommandUsageError(usage);
	if (command !== 'down' && countArg != null) throw new CommandUsageError(usage);

	if (command === 'status') {
		await printStatus();
	} else if (command === 'down') {
		await runner({
			...migrationOptions,
			direction: 'down',
			count: countArg == null ? 1 : parseCount(countArg)
		});
	} else {
		const names = await listMigrationNames();
		const history = await loadHistory();
		if (history.length === 0 && names.length > 0 && (await marketsExist())) {
			log.info('migration.baselined', 'Recording baseline for existing schema', { migration: names[0] });
			await runner({ ...migrationOptions, direction: 'up', count: 1, fake: true });
		}
		await runner({ ...migrationOptions, direction: 'up' });
	}
});
