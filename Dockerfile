# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

COPY . .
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
COPY --from=build /app/static/base_items.json ./static/base_items.json

# Node runs this script with type stripping, so the source it imports has to be present.
COPY scripts/updateCache.ts ./scripts/updateCache.ts
COPY scripts/downloadBatch.ts ./scripts/downloadBatch.ts
COPY scripts/migrateDb.ts ./scripts/migrateDb.ts
COPY scripts/migrations ./scripts/migrations
COPY src/lib/db ./src/lib/db
COPY src/lib/downloader ./src/lib/downloader

EXPOSE 3000
CMD ["node", "build/index.js"]
