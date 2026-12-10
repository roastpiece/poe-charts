import { closePool, query } from '../src/lib/common/db/pool.ts';
import { refreshOverviewLeaderboards } from '../src/lib/common/db/refresh.ts';
import { createLogger } from '../src/lib/common/logger.ts';
import { loadItemDescriptions } from '../src/lib/items.ts';
import { REALMS, type Realm } from '../src/lib/common/realm.ts';
import { runCommand } from './runCommand.ts';

const log = createLogger('filter_categories');

type BackfillCounts = {
	updated: number;
	missing_base_items: number;
	missing_quote_items: number;
};

const backfillRealm = async (realm: Realm): Promise<void> => {
	const catalog = await loadItemDescriptions(realm);
	const byPath = new Map<string, string>();
	for (const [itemPath, item] of Object.entries(catalog)) {
		if (item.filter_category) byPath.set(itemPath.toLowerCase(), item.filter_category);
	}

	const result = await query<BackfillCounts>(
		`WITH catalog AS (
		   SELECT path, category
		   FROM unnest($2::text[], $3::text[]) AS entry(path, category)
		 ),
		 matched AS (
		   SELECT src.id,
		          b.category AS base_category,
		          q.category AS quote_category,
		          CASE WHEN b.path IS NULL THEN src.base_item END AS missing_base,
		          CASE WHEN q.path IS NULL THEN src.quote_item END AS missing_quote
		   FROM markets AS src
		   LEFT JOIN catalog AS b ON b.path = lower(src.base_item)
		   LEFT JOIN catalog AS q ON q.path = lower(src.quote_item)
		   WHERE src.realm = $1
		 ),
		 updated AS (
		   UPDATE markets AS m
		   SET base_filter_category = matched.base_category,
		       quote_filter_category = matched.quote_category,
		       leaderboard_end_ts = NULL
		   FROM matched
		   WHERE m.id = matched.id
		     AND (m.base_filter_category, m.quote_filter_category)
		         IS DISTINCT FROM (matched.base_category, matched.quote_category)
		   RETURNING m.id
		 )
		 SELECT (SELECT COUNT(*)::int FROM updated) AS updated,
		        (SELECT COUNT(DISTINCT missing_base)::int FROM matched WHERE missing_base IS NOT NULL) AS missing_base_items,
		        (SELECT COUNT(DISTINCT missing_quote)::int FROM matched WHERE missing_quote IS NOT NULL) AS missing_quote_items`,
		[realm, [...byPath.keys()], [...byPath.values()]]
	);

	const counts = result[0];
	await refreshOverviewLeaderboards(realm);
	log.info('filter_categories.backfilled', 'Backfilled market filter categories', {
		realm,
		updated: Number(counts?.updated ?? 0),
		missingBaseItems: Number(counts?.missing_base_items ?? 0),
		missingQuoteItems: Number(counts?.missing_quote_items ?? 0)
	});
};

await runCommand(log, async () => {
	try {
		for (const realm of REALMS) await backfillRealm(realm);
	} finally {
		await closePool();
	}
});
