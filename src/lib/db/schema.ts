import fs from 'node:fs/promises';
import { getPool } from './pool.ts';

export const applySchema = async (): Promise<void> => {
	const sql = await fs.readFile('scripts/schema.sql', { encoding: 'utf8' });
	await getPool().query(sql);
};
