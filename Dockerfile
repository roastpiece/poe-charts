# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

COPY . .
ARG GIT_SHA=
ARG ORIGIN=
ENV GIT_SHA=$GIT_SHA
RUN pnpm run items:compress
RUN pnpm build \
	&& rm -rf build/client/markets build/client/cache build/client/base_items.json

FROM node:22-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile --prod

COPY --from=build /app/build ./build

# Node runs this script with type stripping, so the source it imports has to be present.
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
CMD ["node", "build/index.js"]
