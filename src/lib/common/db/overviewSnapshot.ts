import type { SQL } from 'bun';
import type { Realm } from '../realm.ts';
import type { OverviewPairPage, OverviewSort, TopPair } from './overview.ts';
import { query } from './pool.ts';

export type OverviewSnapshot = { endTs: number; revision: string };

type OverviewScope = {
	realm: Realm;
	league: string;
	category: string;
	item: string;
	sort: OverviewSort;
	revision: string;
};

type SnapshotPairRow = {
	file_key: string;
	base_item: string;
	quote_item: string;
	displayed_base_item: string | null;
	displayed_quote_item: string | null;
	volume_base_24h: number | string;
	volume_quote_24h: number | string;
	divine_volume_24h: number | null;
};

const snapshotPair = (row: SnapshotPairRow): TopPair => ({
	fileKey: row.file_key,
	storedBaseItem: row.base_item,
	storedQuoteItem: row.quote_item,
	baseItem: row.displayed_base_item ?? row.base_item,
	quoteItem: row.displayed_quote_item ?? row.quote_item,
	baseVolume: Number(row.volume_base_24h),
	quoteVolume: Number(row.volume_quote_24h),
	divineVolume: row.divine_volume_24h
});

const SORT_COLUMNS = {
	base: { rank: 'base_rank', leader: 'base_leader_id', volume: 'volume_base_24h' },
	quote: { rank: 'quote_rank', leader: 'quote_leader_id', volume: 'volume_quote_24h' },
	divine: { rank: 'divine_rank', leader: 'divine_leader_id', volume: 'divine_volume_24h' }
} satisfies Record<OverviewSort, { rank: string; leader: string; volume: string }>;

const scopeParams = ({ realm, league, category, item, revision }: OverviewScope) => [
	realm, league, item ? 'item' : category ? 'category' : 'all', item || category, revision
];

const GROUP_SCOPE = `g.realm = s.realm AND g.league = s.league
	AND g.filter_kind = $3 AND g.filter_value = $4`;

const SNAPSHOT = `SELECT realm, league, overview_end_ts
	FROM league_summary
	WHERE realm = $1 AND league = $2 AND overview_revision::text = $5`;

const PAIR_COLUMNS = `m.file_key, m.base_item, m.quote_item, m.displayed_base_item, m.displayed_quote_item,
	m.volume_base_24h, m.volume_quote_24h, m.divine_volume_24h`;

export const listSnapshotRelatedFiles = async (
	client: SQL, realm: Realm, league: string, baseItem: string, activeFile: string, sort: OverviewSort
): Promise<string[]> => {
	const { volume } = SORT_COLUMNS[sort];
	const rows = await query<{ file_key: string }>(
		`SELECT m.file_key
		 FROM overview_groups g
		 JOIN markets m ON m.id = ANY(g.market_ids)
		 WHERE g.realm = $1 AND g.league = $2 AND g.filter_kind = 'all' AND g.filter_value = ''
		   AND g.base_item = $3 AND m.file_key <> $4
		 ORDER BY m.${volume} DESC NULLS LAST, m.file_key COLLATE "C"`,
		[realm, league, baseItem, activeFile],
		client
	);
	return rows.map((row) => row.file_key);
};

export const getOverviewSnapshot = async (realm: Realm, league: string): Promise<OverviewSnapshot | null> => {
	const [row] = await query<OverviewSnapshot>(
		`SELECT overview_end_ts AS "endTs", overview_revision::text AS revision
		 FROM league_summary
		 WHERE realm = $1 AND league = $2 AND overview_revision IS NOT NULL`,
		[realm, league]
	);
	return row ?? null;
};

export const listSnapshotLeaders = async (
	scope: OverviewScope,
	page: number,
	pageSize: number
): Promise<OverviewPairPage | null> => {
	const { rank, leader } = SORT_COLUMNS[scope.sort];
	const rows = await query<
		(SnapshotPairRow | { file_key: null }) & { total: number; has_alternates: boolean | null }
	>(
		`WITH snapshot AS (
		   ${SNAPSHOT}
		 )
		 SELECT ${PAIR_COLUMNS}, COALESCE(last_rank.rank, 0) AS total, page.has_alternates
		 FROM snapshot s
		 LEFT JOIN LATERAL (
		   SELECT g.${rank} AS rank
		   FROM overview_groups g
		   WHERE ${GROUP_SCOPE}
		   ORDER BY g.${rank} DESC
		   LIMIT 1
		 ) last_rank ON true
		 LEFT JOIN LATERAL (
		   SELECT g.${rank} AS rank, g.${leader} AS leader_id, cardinality(g.market_ids) > 1 AS has_alternates
		   FROM overview_groups g
		   WHERE ${GROUP_SCOPE}
		     AND g.${rank} > (LEAST($6::int, GREATEST(1, (last_rank.rank::bigint + $7::int - 1) / $7::int)) - 1) * $7::int
		   ORDER BY g.${rank}
		   LIMIT $7::int
		 ) page ON true
		 LEFT JOIN markets m ON m.id = page.leader_id
		 ORDER BY page.rank`,
		[...scopeParams(scope), Math.min(page, 2_147_483_647), pageSize]
	);
	if (rows.length === 0) return null;
	return {
		total: rows[0].total,
		pairs: rows.flatMap((row) =>
			row.file_key === null ? [] : [{ ...snapshotPair(row), hasAlternates: row.has_alternates === true }]
		)
	};
};

export const listSnapshotAlternates = async (
	scope: OverviewScope,
	baseItem: string
): Promise<{ endTs: number; pairs: TopPair[] } | null> => {
	const { leader, volume } = SORT_COLUMNS[scope.sort];
	const rows = await query<
		(SnapshotPairRow | { file_key: null }) & { end_ts: number }
	>(
		`WITH snapshot AS (
		   ${SNAPSHOT}
		 )
		 SELECT s.overview_end_ts AS end_ts, pair.*
		 FROM snapshot s
		 LEFT JOIN LATERAL (
		   SELECT ${PAIR_COLUMNS}
		   FROM overview_groups g
		   JOIN markets m ON m.id = ANY(g.market_ids) AND m.id <> g.${leader}
		   WHERE ${GROUP_SCOPE} AND g.base_item = $6
		 ) pair ON true
		 ORDER BY pair.${volume} DESC NULLS LAST, pair.file_key COLLATE "C"`,
		[...scopeParams(scope), baseItem]
	);
	if (rows.length === 0) return null;
	return {
		endTs: rows[0].end_ts,
		pairs: rows.flatMap((row) => row.file_key === null ? [] : [snapshotPair(row)])
	};
};

/** Rebuild the groups within the transaction that writes the ranked markets. */
export const rebuildOverviewGroups = async (client: SQL, realm: Realm, league: string, endTs: number) => {
	await query('DELETE FROM overview_groups WHERE realm = $1 AND league = $2', [realm, league], client);
	await query(
		`WITH grouped AS (
		   SELECT scope.kind, scope.value, COALESCE(m.displayed_base_item, m.base_item) AS base_item,
		          array_agg(m.id) AS market_ids,
		          (array_agg(m.id ORDER BY m.volume_base_24h DESC NULLS LAST, m.file_key COLLATE "C"))[1] AS base_leader_id,
		          (array_agg(m.id ORDER BY m.volume_quote_24h DESC NULLS LAST, m.file_key COLLATE "C"))[1] AS quote_leader_id,
		          (array_agg(m.id ORDER BY m.divine_volume_24h DESC NULLS LAST, m.file_key COLLATE "C"))[1] AS divine_leader_id
		   FROM markets m
		   CROSS JOIN LATERAL (VALUES
		     ('all', ''),
		     ('category', NULLIF(m.displayed_filter_category, '')),
		     ('item', m.base_item),
		     ('item', NULLIF(m.quote_item, m.base_item))
		   ) AS scope(kind, value)
		   WHERE m.realm = $1 AND m.league = $2
		     AND (m.volume_base_24h > 0 OR m.volume_quote_24h > 0)
		     AND scope.value IS NOT NULL
		   GROUP BY scope.kind, scope.value, COALESCE(m.displayed_base_item, m.base_item)
		 )
		 INSERT INTO overview_groups (
		   realm, league, filter_kind, filter_value, base_item, market_ids,
		   base_leader_id, quote_leader_id, divine_leader_id, base_rank, quote_rank, divine_rank
		 )
		 SELECT $1, $2, g.kind, g.value, g.base_item, g.market_ids,
		        g.base_leader_id, g.quote_leader_id, g.divine_leader_id,
		        row_number() OVER (scope ORDER BY b.volume_base_24h DESC NULLS LAST, b.file_key COLLATE "C"),
		        row_number() OVER (scope ORDER BY q.volume_quote_24h DESC NULLS LAST, q.file_key COLLATE "C"),
		        row_number() OVER (scope ORDER BY d.divine_volume_24h DESC NULLS LAST, d.file_key COLLATE "C")
		 FROM grouped g
		 JOIN markets b ON b.id = g.base_leader_id
		 JOIN markets q ON q.id = g.quote_leader_id
		 JOIN markets d ON d.id = g.divine_leader_id
		 WINDOW scope AS (PARTITION BY g.kind, g.value)`,
		[realm, league],
		client
	);
	await query(
		`UPDATE league_summary
		 SET overview_end_ts = $3, overview_revision = nextval('overview_snapshot_revision_seq')
		 WHERE realm = $1 AND league = $2`,
		[realm, league, endTs],
		client
	);
};
