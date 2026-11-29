ALTER TABLE markets
    ADD COLUMN high_ratio_base integer,
    ADD COLUMN high_ratio_quote integer,
    ADD COLUMN low_ratio_base integer,
    ADD COLUMN low_ratio_quote integer,
    ADD COLUMN priced_ts integer;

UPDATE markets m
SET high_ratio_base = s.high_ratio_base,
    high_ratio_quote = s.high_ratio_quote,
    low_ratio_base = s.low_ratio_base,
    low_ratio_quote = s.low_ratio_quote,
    priced_ts = s.ts
FROM (
    SELECT DISTINCT ON (market_id)
           market_id,
           ts,
           high_ratio_base,
           high_ratio_quote,
           low_ratio_base,
           low_ratio_quote
    FROM market_ticks
    WHERE high_ratio_base > 0
       OR low_ratio_base > 0
       OR high_ratio_quote > 0
       OR low_ratio_quote > 0
    ORDER BY market_id, ts DESC
) s
WHERE m.id = s.market_id;
