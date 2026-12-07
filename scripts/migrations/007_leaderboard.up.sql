ALTER TABLE markets
    ADD COLUMN volume_base_24h bigint,
    ADD COLUMN volume_quote_24h bigint,
    ADD COLUMN divine_volume_24h double precision,
    ADD COLUMN displayed_base_item text,
    ADD COLUMN displayed_quote_item text,
    ADD COLUMN displayed_base_category text GENERATED ALWAYS AS (
        NULLIF(split_part(replace(displayed_base_item, '/', '_'), '_', 3), '')
    ) STORED,
    ADD COLUMN leaderboard_end_ts integer;

CREATE INDEX markets_leaderboard_divine_idx
    ON markets (realm, league, displayed_base_category, divine_volume_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_leaderboard_base_idx
    ON markets (realm, league, displayed_base_category, volume_base_24h DESC NULLS LAST, file_key);

CREATE INDEX markets_leaderboard_quote_idx
    ON markets (realm, league, displayed_base_category, volume_quote_24h DESC NULLS LAST, file_key);
