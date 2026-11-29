DROP INDEX markets_league_quote_category_idx;
DROP INDEX markets_league_base_category_idx;

ALTER TABLE markets
    DROP COLUMN quote_category,
    DROP COLUMN base_category;
