ALTER TABLE markets
    ADD COLUMN base_filter_category text,
    ADD COLUMN quote_filter_category text;

ALTER TABLE markets
    ADD COLUMN displayed_filter_category text GENERATED ALWAYS AS (
        CASE
            WHEN displayed_base_item IS NOT DISTINCT FROM base_item THEN base_filter_category
            WHEN displayed_base_item IS NOT DISTINCT FROM quote_item THEN quote_filter_category
            ELSE NULL
        END
    ) STORED;

CREATE INDEX markets_realm_league_base_filter_category_idx
    ON markets (realm, league, base_filter_category);

CREATE INDEX markets_realm_league_quote_filter_category_idx
    ON markets (realm, league, quote_filter_category);

DROP INDEX markets_leaderboard_divine_idx;
DROP INDEX markets_leaderboard_base_idx;
DROP INDEX markets_leaderboard_quote_idx;

CREATE INDEX markets_leaderboard_divine_idx
    ON markets (realm, league, displayed_filter_category, divine_volume_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_leaderboard_base_idx
    ON markets (realm, league, displayed_filter_category, volume_base_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_leaderboard_quote_idx
    ON markets (realm, league, displayed_filter_category, volume_quote_24h DESC NULLS LAST, file_key);

DROP INDEX markets_realm_league_base_category_idx;
DROP INDEX markets_realm_league_quote_category_idx;
