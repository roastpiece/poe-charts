import type { SQL } from 'bun';
import { itemFilterCategory } from '../../items.ts';
import type { ExchangeMarket, ExchangeResponse } from '../interfaces.ts';
import type { Realm } from '../realm.ts';
import { isPrivateLeague } from './leagues.ts';
import { getPool, query } from './pool.ts';
import { tickFromMarket, type TickRow } from './ticks.ts';

export type SyncTable = 'sync_state' | 'batch_sync_state';

const TICK_COLUMNS = [
	'market_id',
	'ts',
	'high_ratio_base',
	'high_ratio_quote',
	'low_ratio_base',
	'low_ratio_quote',
	'volume_base',
	'volume_quote',
	'high_stock_base',
	'high_stock_quote',
	'low_stock_base',
	'low_stock_quote'
] as const;

export const upsertMarket = async (
	client: SQL,
	realm: Realm,
	league: string,
	marketId: string,
	baseItem: string,
	quoteItem: string
): Promise<number> => {
	const [baseFilterCategory, quoteFilterCategory] = await Promise.all([
		itemFilterCategory(realm, baseItem),
		itemFilterCategory(realm, quoteItem)
	]);
	const result = await query<{ id: number }>(
		`INSERT INTO markets (realm, league, market_id, base_item, quote_item, base_filter_category, quote_filter_category)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 ON CONFLICT (realm, league, market_id) DO UPDATE SET
		   leaderboard_end_ts = CASE
		     WHEN (markets.base_item, markets.quote_item, markets.base_filter_category, markets.quote_filter_category)
		          IS DISTINCT FROM
		          (EXCLUDED.base_item, EXCLUDED.quote_item, EXCLUDED.base_filter_category, EXCLUDED.quote_filter_category)
		     THEN NULL ELSE markets.leaderboard_end_ts
		   END,
		   base_item = EXCLUDED.base_item,
		   quote_item = EXCLUDED.quote_item,
		   base_filter_category = EXCLUDED.base_filter_category,
		   quote_filter_category = EXCLUDED.quote_filter_category
		 RETURNING id`,
		[realm, league, marketId, baseItem, quoteItem, baseFilterCategory, quoteFilterCategory],
		client
	);
	return result[0].id;
};

export const insertTicks = async (client: SQL, marketPk: number, ticks: TickRow[]): Promise<void> => {
	const unique = new Map<number, TickRow>();
	for (const tick of ticks) unique.set(tick.ts, tick);
	const rows = Array.from(unique.values());
	if (rows.length === 0) return;

	const batchSize = 500;

	for (let offset = 0; offset < rows.length; offset += batchSize) {
		const batch = rows.slice(offset, offset + batchSize);
		const values: number[] = [];
		const tuples: string[] = [];

		for (const tick of batch) {
			const base = values.length;
			values.push(
				marketPk,
				tick.ts,
				tick.highRatioBase,
				tick.highRatioQuote,
				tick.lowRatioBase,
				tick.lowRatioQuote,
				tick.volumeBase,
				tick.volumeQuote,
				tick.highStockBase,
				tick.highStockQuote,
				tick.lowStockBase,
				tick.lowStockQuote
			);
			const placeholders = TICK_COLUMNS.map((_, index) => `$${base + index + 1}`);
			tuples.push(`(${placeholders.join(', ')})`);
		}

		await query(
			`INSERT INTO market_ticks (${TICK_COLUMNS.join(', ')})
			 VALUES ${tuples.join(', ')}
			 ON CONFLICT (market_id, ts) DO NOTHING`,
			values,
			client
		);
	}

	let latestTs = rows[0].ts;
	let lastTradedTs: number | null = null;
	let priced: TickRow | null = null;
	for (const tick of rows) {
		if (tick.ts > latestTs) latestTs = tick.ts;
		if ((tick.volumeBase > 0 || tick.volumeQuote > 0) && (lastTradedTs == null || tick.ts > lastTradedTs)) {
			lastTradedTs = tick.ts;
		}
		const hasRatio =
			tick.highRatioBase > 0 || tick.lowRatioBase > 0 || tick.highRatioQuote > 0 || tick.lowRatioQuote > 0;
		if (hasRatio && (priced == null || tick.ts > priced.ts)) priced = tick;
	}

	await query(
		`UPDATE markets
		 SET latest_ts = GREATEST(COALESCE(latest_ts, $2), $2),
		     last_traded_ts = CASE
		       WHEN $3::integer IS NULL THEN last_traded_ts
		       ELSE GREATEST(COALESCE(last_traded_ts, $3::integer), $3::integer)
		     END,
		     high_ratio_base = CASE
		       WHEN $4::integer IS NULL OR priced_ts > $4::integer THEN high_ratio_base
		       ELSE $5
		     END,
		     high_ratio_quote = CASE
		       WHEN $4::integer IS NULL OR priced_ts > $4::integer THEN high_ratio_quote
		       ELSE $6
		     END,
		     low_ratio_base = CASE
		       WHEN $4::integer IS NULL OR priced_ts > $4::integer THEN low_ratio_base
		       ELSE $7
		     END,
		     low_ratio_quote = CASE
		       WHEN $4::integer IS NULL OR priced_ts > $4::integer THEN low_ratio_quote
		       ELSE $8
		     END,
		     priced_ts = CASE
		       WHEN $4::integer IS NULL THEN priced_ts
		       ELSE GREATEST(COALESCE(priced_ts, $4::integer), $4::integer)
		     END
		 WHERE id = $1`,
		[
			marketPk,
			latestTs,
			lastTradedTs,
			priced?.ts ?? null,
			priced?.highRatioBase ?? null,
			priced?.highRatioQuote ?? null,
			priced?.lowRatioBase ?? null,
			priced?.lowRatioQuote ?? null
		],
		client
	);
};

const writeExchangePage = async (
	client: SQL,
	realm: Realm,
	data: ExchangeResponse,
	timestamp: number
): Promise<void> => {
	const markets = new Map<string, ExchangeMarket>();
	for (const market of data.markets) {
		if (isPrivateLeague(market.league)) continue;
		if (market.market_pair.length < 2) continue;
		markets.set(`${market.league}\0${market.market_id}`, market);
	}

	for (const market of markets.values()) {
		const [base, quote] = market.market_pair;
		const marketPk = await upsertMarket(client, realm, market.league, market.market_id, base, quote);
		await insertTicks(client, marketPk, [tickFromMarket(market, timestamp)]);
	}
};

const upsertNextChangeId = async (
	client: SQL,
	table: SyncTable,
	realm: Realm,
	nextChangeId: number
): Promise<void> => {
	await query(
		`INSERT INTO ${table} (realm, next_change_id)
		 VALUES ($1, $2)
		 ON CONFLICT (realm) DO UPDATE SET
		   next_change_id = EXCLUDED.next_change_id,
		   updated_at = now()`,
		[realm, nextChangeId],
		client
	);
};

export const saveExchangePage = async (realm: Realm, data: ExchangeResponse, timestamp: number): Promise<void> => {
	await getPool().begin(async (client) => {
		await writeExchangePage(client, realm, data, timestamp);
		await upsertNextChangeId(client, 'sync_state', realm, data.next_change_id);
	});
};

export type ExchangePage = {
	data: ExchangeResponse;
	timestamp: number;
};

export const saveExchangeBatch = async (
	realm: Realm,
	pages: ExchangePage[],
	nextChangeId: number,
	table: SyncTable = 'batch_sync_state'
): Promise<void> => {
	await getPool().begin(async (client) => {
		for (const page of pages) {
			await writeExchangePage(client, realm, page.data, page.timestamp);
		}
		await upsertNextChangeId(client, table, realm, nextChangeId);
	});
};

const readNextChangeId = async (table: SyncTable, realm: Realm): Promise<number | null> => {
	const result = await query<{ next_change_id: string }>(
		`SELECT next_change_id FROM ${table} WHERE realm = $1`,
		[realm]
	);
	const nextChangeId = result[0]?.next_change_id;
	return nextChangeId == null ? null : Number(nextChangeId);
};

export const getBatchNextChangeId = async (realm: Realm): Promise<number | null> =>
	readNextChangeId('batch_sync_state', realm);

export const getNextChangeId = async (realm: Realm, table: SyncTable = 'sync_state'): Promise<number | null> =>
	readNextChangeId(table, realm);

export const setNextChangeId = async (realm: Realm, nextChangeId: number): Promise<void> => {
	await query(
		`INSERT INTO sync_state (realm, next_change_id)
		 VALUES ($1, $2)
		 ON CONFLICT (realm) DO UPDATE SET
		   next_change_id = GREATEST(sync_state.next_change_id, EXCLUDED.next_change_id),
		   updated_at = now()`,
		[realm, nextChangeId]
	);
};
