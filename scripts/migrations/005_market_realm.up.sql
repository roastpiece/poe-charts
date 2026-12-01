ALTER TABLE markets
    ADD COLUMN realm text NOT NULL DEFAULT 'pc';

ALTER TABLE markets DROP CONSTRAINT markets_league_market_id_key;
ALTER TABLE markets ADD CONSTRAINT markets_realm_league_market_id_key UNIQUE (realm, league, market_id);

ALTER TABLE markets DROP CONSTRAINT markets_league_file_key_key;
ALTER TABLE markets ADD CONSTRAINT markets_realm_league_file_key_key UNIQUE (realm, league, file_key);

DROP INDEX markets_league_base_category_idx;
DROP INDEX markets_league_quote_category_idx;

CREATE INDEX markets_realm_league_base_category_idx ON markets (realm, league, base_category);
CREATE INDEX markets_realm_league_quote_category_idx ON markets (realm, league, quote_category);

ALTER TABLE sync_state ADD COLUMN realm text NOT NULL DEFAULT 'pc';
ALTER TABLE sync_state DROP CONSTRAINT sync_state_pkey;
ALTER TABLE sync_state DROP CONSTRAINT sync_state_id_check;
ALTER TABLE sync_state DROP COLUMN id;
ALTER TABLE sync_state ADD PRIMARY KEY (realm);

ALTER TABLE batch_sync_state ADD COLUMN realm text NOT NULL DEFAULT 'pc';
ALTER TABLE batch_sync_state DROP CONSTRAINT batch_sync_state_pkey;
ALTER TABLE batch_sync_state DROP CONSTRAINT batch_sync_state_id_check;
ALTER TABLE batch_sync_state DROP COLUMN id;
ALTER TABLE batch_sync_state ADD PRIMARY KEY (realm);
