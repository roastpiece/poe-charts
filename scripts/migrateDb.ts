import path from 'node:path';
import type { SQL } from 'bun';
import { closePool, getPool } from '../src/lib/common/db/pool.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { CommandFailableError, CommandUsageError, runCommand } from './runCommand.ts';

const log = createLogger('migrate_database');

const usage = 'Usage: bun scripts/migrateDb.ts [up|down|status] [count]';

// Reuse node-pg-migrate's lock so both runners coordinate during rollout.
const MIGRATION_LOCK = 7241865325823964n;
const migrationsDir = path.join(import.meta.dirname, 'migrations');

type HistoryRow = {
	name: string;
	runOn: Date | string;
};

type Migration = {
	name: string;
	up?: string;
	down?: string;
	single?: string;
};

const migrationPrefix = (name: string): number => {
	const prefix = /^(\d+)/.exec(name)?.[1];
	if (prefix == null) throw new Error(`Cannot determine numeric prefix for "${name}"`);
	const value = Number(prefix);
	if (!Number.isSafeInteger(value)) throw new Error(`Numeric prefix of "${name}" is too large`);
	return value;
};

const listMigrations = async (): Promise<Migration[]> => {
	let entries: string[];
	try {
		entries = await Array.fromAsync(new Bun.Glob('*').scan({ cwd: migrationsDir }));
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
		throw error;
	}

	const groups = new Map<string, Migration>();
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

		const group = groups.get(id) ?? { name: id };
		if (group[kind]) throw new Error(`Duplicate ${kind} SQL migration for ${id}`);
		group[kind] = path.join(migrationsDir, file);
		groups.set(id, group);
	}

	for (const { name, single, up, down } of groups.values()) {
		if (single && (up || down)) {
			throw new Error(`Conflicting SQL migration files for ${name}: cannot mix .sql with .up/.down`);
		}
		if (down && !up) throw new Error(`Found .down.sql without matching .up.sql for ${name}`);
	}

	return [...groups.values()].sort((a, b) =>
		migrationPrefix(a.name) - migrationPrefix(b.name) || a.name.localeCompare(b.name)
	);
};

const loadHistory = async (client: SQL = getPool()): Promise<HistoryRow[]> => {
	const [table] = await client`SELECT to_regclass('public.pgmigrations')::text AS rel`;
	if (table.rel == null) return [];

	const rows = await client<{ name: string; run_on: Date | string }[]>`
		SELECT name, run_on FROM public.pgmigrations ORDER BY run_on, id
	`;
	return rows.map((row) => ({ name: row.name, runOn: row.run_on }));
};

const formatRunOn = (runOn: Date | string): string => {
	return runOn instanceof Date ? runOn.toISOString() : String(runOn);
};

const printStatus = async (): Promise<void> => {
	const names = (await listMigrations()).map(({ name }) => name);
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

async function readMigration(migration: Migration, direction: 'up' | 'down'): Promise<string> {
	const file = migration[direction];
	if (file) return Bun.file(file).text();

	if (migration.single) {
		const sql = await Bun.file(migration.single).text();
		const up = sql.search(/^\s*--[\s-]*up\s+migration/im);
		const down = sql.search(/^\s*--[\s-]*down\s+migration/im);
		if (direction === 'up') return up < 0 ? sql : sql.slice(up, down > up ? down : undefined);
		if (down >= 0) return sql.slice(down, up > down ? up : undefined);
	}
	throw new Error(`Migration ${migration.name} has no ${direction} SQL`);
}

async function migrate(direction: 'up' | 'down', count: number): Promise<void> {
	const migrations = await listMigrations();
	const client = await getPool().reserve();
	try {
		const [lock] = await client`SELECT pg_try_advisory_lock(${MIGRATION_LOCK}::bigint) AS acquired`;
		if (!lock.acquired) throw new CommandFailableError('Another database migration is already running.');

		try {
			await client`
				CREATE TABLE IF NOT EXISTS public.pgmigrations (
					id serial PRIMARY KEY,
					name varchar(255) NOT NULL,
					run_on timestamp NOT NULL
				)
			`;
			const history = await loadHistory(client);
			for (let i = 0; i < Math.min(history.length, migrations.length); i++) {
				if (history[i].name !== migrations[i].name) {
					throw new CommandUsageError(`Migration ${migrations[i].name} precedes applied migration ${history[i].name}.`);
				}
			}

			const byName = new Map(migrations.map((migration) => [migration.name, migration]));
			const applied = new Set(history.map(({ name }) => name));
			const selected = direction === 'up'
				? migrations.filter(({ name }) => !applied.has(name))
				: history.slice(-count).reverse().map(({ name }) => {
					const migration = byName.get(name);
					if (!migration) throw new CommandUsageError(`Applied migration ${name} is missing its SQL files.`);
					return migration;
				});

			const [schema] = await client`SELECT to_regclass('public.markets') IS NOT NULL AS initialized`;
			const baseline = direction === 'up' && history.length === 0 && schema.initialized ? selected[0] : undefined;
			for (const migration of selected) {
				const sql = migration === baseline ? null : await readMigration(migration, direction);
				await client.begin(async (tx) => {
					if (sql?.trim()) await tx.unsafe(sql).simple();
					if (direction === 'up') {
						await tx`INSERT INTO public.pgmigrations (name, run_on) VALUES (${migration.name}, NOW())`;
					} else {
						await tx`DELETE FROM public.pgmigrations WHERE name = ${migration.name}`;
					}
				});
				if (migration === baseline) {
					log.info('migration.baselined', 'Recorded baseline for existing schema', { migration: migration.name });
				} else {
					log.info('migration.progress', 'Ran migration', { migration: migration.name, direction });
				}
			}
		} finally {
			await client`SELECT pg_advisory_unlock(${MIGRATION_LOCK}::bigint)`;
		}
	} finally {
		client.release();
	}
}

await runCommand(log, async () => {
	const [command = 'up', countArg, extra] = Bun.argv.slice(2);
	if (command !== 'up' && command !== 'down' && command !== 'status') {
		throw new CommandUsageError(usage);
	}
	if (extra != null || (command !== 'down' && countArg != null)) {
		throw new CommandUsageError(usage);
	}
	if (!Bun.env.DATABASE_URL) {
		throw new CommandUsageError('DATABASE_URL is not set. Copy .env.example to .env or export DATABASE_URL.');
	}

	if (command === 'status') {
		await printStatus();
	} else {
		await migrate(command, countArg == null ? 1 : parseCount(countArg));
	}
}).finally(closePool);
