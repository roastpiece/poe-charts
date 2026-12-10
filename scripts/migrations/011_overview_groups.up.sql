CREATE SEQUENCE overview_snapshot_revision_seq;

ALTER TABLE league_summary
    ADD COLUMN overview_end_ts integer,
    ADD COLUMN overview_revision bigint,
    ADD CHECK ((overview_end_ts IS NULL) = (overview_revision IS NULL));

CREATE TABLE overview_groups (
    realm text NOT NULL,
    league text NOT NULL,
    filter_kind text NOT NULL,
    filter_value text NOT NULL,
    base_item text NOT NULL,
    market_ids integer[] NOT NULL,
    base_leader_id integer NOT NULL,
    quote_leader_id integer NOT NULL,
    divine_leader_id integer NOT NULL,
    base_rank integer NOT NULL,
    quote_rank integer NOT NULL,
    divine_rank integer NOT NULL,
    PRIMARY KEY (realm, league, filter_kind, filter_value, base_item),
    FOREIGN KEY (realm, league) REFERENCES league_summary (realm, league) ON DELETE CASCADE
);

CREATE UNIQUE INDEX overview_groups_base_rank_idx
    ON overview_groups (realm, league, filter_kind, filter_value, base_rank);
CREATE UNIQUE INDEX overview_groups_quote_rank_idx
    ON overview_groups (realm, league, filter_kind, filter_value, quote_rank);
CREATE UNIQUE INDEX overview_groups_divine_rank_idx
    ON overview_groups (realm, league, filter_kind, filter_value, divine_rank);
