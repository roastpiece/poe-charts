# syntax=docker/dockerfile:1

FROM oven/bun:1.4.5-alpine AS bun-runtime

FROM bun-runtime AS dependencies
WORKDIR /app
COPY package.json bun.lock ./

FROM dependencies AS build
COPY . .
RUN bun install --frozen-lockfile
ARG GIT_SHA=
ARG ORIGIN=
ENV GIT_SHA=$GIT_SHA
RUN bun scripts/compressItems.ts
RUN bun run build \
	&& rm -rf build/client/markets build/client/cache build/client/base_items.json

FROM dependencies AS production-dependencies
RUN bun install --frozen-lockfile --production --ignore-scripts

FROM bun-runtime AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY package.json ./
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/build ./build

# Bun runs the maintenance scripts directly from their TypeScript sources.
COPY scripts/updateCache.ts ./scripts/updateCache.ts
COPY scripts/updateCacheHourly.ts ./scripts/updateCacheHourly.ts
COPY scripts/downloadBatch.ts ./scripts/downloadBatch.ts
COPY scripts/refreshDatabase.ts ./scripts/refreshDatabase.ts
COPY scripts/migrateDb.ts ./scripts/migrateDb.ts
COPY scripts/runCommand.ts ./scripts/runCommand.ts
COPY scripts/backfillFilterCategories.ts ./scripts/backfillFilterCategories.ts
COPY scripts/migrations ./scripts/migrations
COPY src/lib/common ./src/lib/common
COPY src/lib/items.ts ./src/lib/items.ts
COPY static/items.json static/items-poe2.json ./static/

EXPOSE 3000
CMD ["bun", "./build/index.js"]
