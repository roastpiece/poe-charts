import { closePool } from '../src/lib/db/pool.ts';
import { applySchema } from '../src/lib/db/schema.ts';
import { downloadLatestData } from '../src/lib/downloader/downloader.ts';

try {
	await applySchema();
	await downloadLatestData();
	console.log('Done.');
} finally {
	await closePool();
}
