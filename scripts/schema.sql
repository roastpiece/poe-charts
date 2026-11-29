CREATE TABLE IF NOT EXISTS markets (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    league text NOT NULL,
    market_id text NOT NULL,
    base_item text NOT NULL,
    quote_item text NOT NULL,
    file_key text GENERATED ALWAYS AS (replace(replace(market_id, '/', '_'), '|', '-')) STORED,
    UNIQUE (league, market_id),
    UNIQUE (league, file_key)
);

CREATE TABLE IF NOT EXISTS market_ticks (
    market_id integer NOT NULL REFERENCES markets (id) ON DELETE CASCADE,
    ts integer NOT NULL,
    high_ratio_base integer NOT NULL,
    high_ratio_quote integer NOT NULL,
    low_ratio_base integer NOT NULL,
    low_ratio_quote integer NOT NULL,
    volume_base integer NOT NULL,
    volume_quote integer NOT NULL,
    high_stock_base integer NOT NULL,
    high_stock_quote integer NOT NULL,
    low_stock_base integer NOT NULL,
    low_stock_quote integer NOT NULL,
    PRIMARY KEY (market_id, ts)
);

CREATE TABLE IF NOT EXISTS sync_state (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    next_change_id bigint NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS batch_sync_state (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    next_change_id bigint NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
