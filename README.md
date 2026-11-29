# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```sh
# create a new project
npx sv create my-app
```

To recreate this project with the same configuration:

```sh
# recreate this project
pnpm dlx sv@0.13.0 create --template minimal --types ts --install pnpm ./
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Path of Exile currency exchange chart

This app contains a page at `/` that renders a `lightweight-charts` area chart from the Path of Exile Currency Exchange API (`/currency-exchange`).
It also contains a token management page at `/tokens` for PoE OAuth endpoints.

### Authentication

The Currency Exchange endpoint requires an OAuth token with `service:cxapi` scope. You can provide it either:

- Server-side (recommended): set `POE_ACCESS_TOKEN` in your environment.
- Via OAuth client credentials: set `POE_CLIENT_ID` and `POE_CLIENT_SECRET` and the server route will fetch a token from `/oauth/token` using `grant_type=client_credentials` and `scope=service:cxapi`.

The page also includes:

- `Authorize service:cxapi` button to verify server-side OAuth can acquire a token.
- Links to PoE authorization docs and the developer portal where you can create/manage your OAuth client.

## OAuth token manager page

The `/tokens` page provides forms for:

- Building `/oauth/authorize` URLs (PKCE fields included)
- Creating tokens via `/oauth/token` (`client_credentials`, `authorization_code`, `refresh_token`)
- Introspecting tokens via `/oauth/token/introspect`
- Revoking tokens via `/oauth/token/revoke`

All `/oauth/token*` calls are proxied through server routes in this app and use `POE_CLIENT_ID` + `POE_CLIENT_SECRET`.

Example:

```sh
POE_ACCESS_TOKEN=your_token_here pnpm dev
```

or

```sh
POE_CLIENT_ID=your_client_id POE_CLIENT_SECRET=your_client_secret pnpm dev
```

## Market data

Currency exchange series are stored in Postgres. `compose.yaml` starts a local database. The app container is behind the `app` profile so `docker compose up -d` only starts Postgres.

```sh
docker compose up -d
cp .env.example .env
pnpm db:migrate
pnpm db:import
pnpm dev
```

`pnpm db:migrate` applies pending SQL migrations. On a database that already has the tables and no migration history, the first migration is recorded without replaying it. `pnpm db:import` loads `static/markets` and records the next change id from the newest `static/cache` snapshot. Later `pnpm fetch` inserts new PoE pages directly into Postgres.

To run the same migration inside the app image:

```sh
docker compose --profile app run --rm app node scripts/migrateDb.ts
```

To run the built server against that database:

```sh
docker compose --profile app up --build
```

The app listens on port 3000. `DATABASE_URL` inside that container points at the `postgres` service.

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.
