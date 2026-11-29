import { closePool } from '../src/lib/db/pool.ts';
import { downloadLatestData } from '../src/lib/downloader/downloader.ts';

try {
	await downloadLatestData();
	console.log('Done.');
} finally {
	await closePool();
}
