DROP TABLE overview_groups;
ALTER TABLE league_summary DROP COLUMN overview_end_ts, DROP COLUMN overview_revision;
DROP SEQUENCE overview_snapshot_revision_seq;
