import { downloadLatestData } from "../src/lib/downloader/downloader.ts"
import { migrate } from "../src/lib/downloader/migrate.ts"

await downloadLatestData();
await migrate();

console.log("Done.");