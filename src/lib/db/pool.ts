import fs from 'node:fs';
import pg from 'pg';

const loadEnvFile = (): void => {
	if (process.env.DATABASE_URL) return;

	let text: string;
	try {
		text = fs.readFileSync('.env', { encoding: 'utf8' });
	} catch {
		return;
	}

	for (const line of text.split('\n')) {
		const trimmed = line.trim();
		if (trimmed === '' || trimmed.startsWith('#')) continue;

		const separator = trimmed.indexOf('=');
		if (separator === -1) continue;

		const key = trimmed.slice(0, separator).trim();
		let value = trimmed.slice(separator + 1).trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}

		if (key !== '' && process.env[key] == null) process.env[key] = value;
	}
};

loadEnvFile();

pg.types.setTypeParser(20, (value) => Number(value));

let pool: pg.Pool | null = null;

export const getPool = (): pg.Pool => {
	if (pool) return pool;

	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) {
		throw new Error('DATABASE_URL is not set. Copy .env.example to .env or export DATABASE_URL.');
	}

	pool = new pg.Pool({ connectionString });
	return pool;
};

export const closePool = async (): Promise<void> => {
	if (!pool) return;
	const current = pool;
	pool = null;
	await current.end();
};
