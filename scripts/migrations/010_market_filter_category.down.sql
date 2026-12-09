DROP INDEX markets_realm_league_quote_filter_category_idx;
DROP INDEX markets_realm_league_base_filter_category_idx;

DROP INDEX markets_leaderboard_quote_idx;
DROP INDEX markets_leaderboard_base_idx;
DROP INDEX markets_leaderboard_divine_idx;

ALTER TABLE markets
    DROP COLUMN displayed_filter_category,
    DROP COLUMN quote_filter_category,
    DROP COLUMN base_filter_category;

CREATE INDEX markets_leaderboard_divine_idx
    ON markets (realm, league, displayed_base_category, divine_volume_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_leaderboard_base_idx
    ON markets (realm, league, displayed_base_category, volume_base_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_leaderboard_quote_idx
    ON markets (realm, league, displayed_base_category, volume_quote_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_realm_league_base_category_idx ON markets (realm, league, base_category);
CREATE INDEX markets_realm_league_quote_category_idx ON markets (realm, league, quote_category);
