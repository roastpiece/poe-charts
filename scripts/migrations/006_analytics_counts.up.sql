-- Up Migration
CREATE TABLE analytics_daily_counts (
    day date NOT NULL,
    page text NOT NULL,
    base_item text NOT NULL,
    quote_item text NOT NULL,
    count bigint NOT NULL,
    PRIMARY KEY (day, page, base_item, quote_item),
    CHECK (
        (page = 'overview' AND base_item = '' AND quote_item = '') OR
        (page = 'chart' AND base_item <> '' AND quote_item <> '')
    )
);

CREATE TABLE analytics_chart_retries (
    retry_key uuid PRIMARY KEY,
    expires_at timestamptz NOT NULL
);

CREATE INDEX analytics_chart_retries_expires_at_idx ON analytics_chart_retries (expires_at);
