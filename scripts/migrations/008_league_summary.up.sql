CREATE TABLE league_summary (
    realm text NOT NULL,
    league text NOT NULL,
    latest_ts integer,
    last_traded_ts integer,
    PRIMARY KEY (realm, league)
);
