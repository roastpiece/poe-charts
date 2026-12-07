DROP INDEX markets_leaderboard_quote_idx;
DROP INDEX markets_leaderboard_base_idx;
DROP INDEX markets_leaderboard_divine_idx;

ALTER TABLE markets
    DROP COLUMN displayed_base_category,
    DROP COLUMN displayed_quote_item,
    DROP COLUMN displayed_base_item,
    DROP COLUMN divine_volume_24h,
    DROP COLUMN volume_quote_24h,
    DROP COLUMN volume_base_24h,
    DROP COLUMN leaderboard_end_ts;
