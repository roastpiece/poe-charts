---
name: db-migrations
description: >-
  Add, apply, and roll back Postgres schema changes with scripts/migrateDb.ts
  and paired SQL files in scripts/migrations. Use when changing tables, columns,
  indexes, or constraints, when writing a migration, or when the user mentions
  migrateDb, db:migrate, pgmigrations, or the database schema.
---

# Database migrations

Postgres schema changes go through `scripts/migrateDb.ts` (Bun SQL) and SQL files in `scripts/migrations`. Do not apply schema from app code, `fetch`, `db:import`, or `downloadBatch`, and do not mount SQL into `docker-entrypoint-initdb.d`.

`DATABASE_URL` comes from the environment or `.env` (see `.env.example`). The app image sets it to the `postgres` service.

## Commands

From the repo root:

```sh
bun run db:migrate status
bun run db:migrate
bun run db:migrate down
bun run db:migrate down 2
```

`up` is the default and applies every pending migration. `down` with no count reverts one. `down` count must be a positive integer.

Inside the app image (read-only `status`, or `up` when that database should change):

```sh
docker compose --profile app run --rm app bun scripts/migrateDb.ts status
```

The script handles the SQL files, history table, order check, and baseline.

## Add a migration

1. Run `bun run db:migrate status`. The next file prefix is one higher than the highest existing number, zero-padded to three digits (`002`, `003`).
2. Add both files. The history name is the shared stem, so `002_add_foo.up.sql` and `002_add_foo.down.sql` are one migration named `002_add_foo`.
3. `up` is the change. `down` undoes it, including dropping new tables in foreign-key order (dependents first).
4. Use plain `CREATE` / `ALTER` / `DROP`, not `IF NOT EXISTS` or `IF EXISTS`. A second real run must fail.
5. Run `status`, then `bun run db:migrate`, then `status` again. The new name should be `applied`.

Do not run `down` against the real database unless the user explicitly asks. A throwaway database is the place to prove `down` and a second `up`.

## Rules

- Never edit a migration that `status` shows as `applied`. There is no SQL checksum; a changed file is not detected. Put the change in a new pair.
- A new prefix must sort after every applied migration. The migration runner rejects a new migration that sorts earlier.
- Do not mix `002_name.sql` with `002_name.up.sql` / `002_name.down.sql`. A `.down.sql` without a matching `.up.sql` is an error.
- Each file runs in its own transaction. A failed later file leaves earlier files applied; the next `up` continues.
- A second migrate exits if the advisory lock is already held.
- `pgmigrations` is the history table. It is not part of `001_init`.
- When history is empty and `public.markets` already exists, `up` records only the first pending migration as applied and does not run its SQL, then applies the rest for real. An empty database runs every file. Do not depend on that baseline for a new change.
- New files under `scripts/migrations/` are copied by the existing `Dockerfile` `COPY scripts/migrations` line. No image change is required for another SQL pair.
