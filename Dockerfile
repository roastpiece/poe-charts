# syntax=docker/dockerfile:1

FROM oven/bun:1.4.5-alpine AS bun-runtime

FROM node:22-alpine AS tooling
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./

FROM tooling AS build
COPY --from=bun-runtime /usr/local/bin/bun /usr/local/bin/bun
RUN pnpm install --frozen-lockfile

COPY . .
ARG GIT_SHA=
ARG ORIGIN=
ENV GIT_SHA=$GIT_SHA
RUN bun scripts/compressItems.ts
RUN pnpm build \
	&& rm -rf build/client/markets build/client/cache build/client/base_items.json

FROM tooling AS production-dependencies
RUN pnpm install --frozen-lockfile --prod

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
COPY scripts/downloadBatch.ts ./scripts/downloadBatch.ts
COPY scripts/refreshDatabase.ts ./scripts/refreshDatabase.ts
COPY scripts/migrateDb.ts ./scripts/migrateDb.ts
COPY scripts/runCommand.ts ./scripts/runCommand.ts
COPY scripts/migrations ./scripts/migrations
COPY src/lib/common ./src/lib/common
COPY src/lib/items.ts ./src/lib/items.ts
COPY static/items.json static/items-poe2.json ./static/

EXPOSE 3000
CMD ["bun", "./build/index.js"]
