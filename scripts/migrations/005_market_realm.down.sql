ALTER TABLE batch_sync_state ADD COLUMN id boolean DEFAULT true;
UPDATE batch_sync_state SET id = true;
ALTER TABLE batch_sync_state DROP CONSTRAINT batch_sync_state_pkey;
ALTER TABLE batch_sync_state DROP COLUMN realm;
ALTER TABLE batch_sync_state ALTER COLUMN id SET NOT NULL;
ALTER TABLE batch_sync_state ADD PRIMARY KEY (id);
ALTER TABLE batch_sync_state ADD CONSTRAINT batch_sync_state_id_check CHECK (id);

ALTER TABLE sync_state ADD COLUMN id boolean DEFAULT true;
UPDATE sync_state SET id = true;
ALTER TABLE sync_state DROP CONSTRAINT sync_state_pkey;
ALTER TABLE sync_state DROP COLUMN realm;
ALTER TABLE sync_state ALTER COLUMN id SET NOT NULL;
ALTER TABLE sync_state ADD PRIMARY KEY (id);
ALTER TABLE sync_state ADD CONSTRAINT sync_state_id_check CHECK (id);

DROP INDEX markets_realm_league_quote_category_idx;
DROP INDEX markets_realm_league_base_category_idx;

ALTER TABLE markets DROP CONSTRAINT markets_realm_league_file_key_key;
ALTER TABLE markets DROP CONSTRAINT markets_realm_league_market_id_key;

ALTER TABLE markets
    ADD CONSTRAINT markets_league_market_id_key UNIQUE (league, market_id),
    ADD CONSTRAINT markets_league_file_key_key UNIQUE (league, file_key);

CREATE INDEX markets_league_base_category_idx ON markets (league, base_category);
CREATE INDEX markets_league_quote_category_idx ON markets (league, quote_category);

ALTER TABLE markets DROP COLUMN realm;
