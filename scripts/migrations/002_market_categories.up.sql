ALTER TABLE markets
    ADD COLUMN base_category text GENERATED ALWAYS AS (
        NULLIF(split_part(replace(base_item, '/', '_'), '_', 3), '')
    ) STORED,
    ADD COLUMN quote_category text GENERATED ALWAYS AS (
        NULLIF(split_part(replace(quote_item, '/', '_'), '_', 3), '')
    ) STORED;

CREATE INDEX markets_league_base_category_idx ON markets (league, base_category);
CREATE INDEX markets_league_quote_category_idx ON markets (league, quote_category);
