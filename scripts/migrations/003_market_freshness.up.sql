ALTER TABLE markets
    ADD COLUMN latest_ts integer,
    ADD COLUMN last_traded_ts integer;

UPDATE markets m
SET latest_ts = s.latest_ts,
    last_traded_ts = s.last_traded_ts
FROM (
    SELECT market_id,
           MAX(ts) AS latest_ts,
           MAX(ts) FILTER (WHERE volume_base > 0 OR volume_quote > 0) AS last_traded_ts
    FROM market_ticks
    GROUP BY market_id
) s
WHERE m.id = s.market_id;
