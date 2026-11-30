import { closePool } from '../src/lib/common/db/pool.ts';
import { downloadLatestData } from '../src/lib/common/downloader/downloader.ts';

try {
	await downloadLatestData();
	console.log('Done.');
} finally {
	await closePool();
}
