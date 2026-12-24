# syntax=docker/dockerfile:1

# ─── Dépendances ────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/
COPY packages/db/package.json packages/db/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci

# ─── Build ──────────────────────────────────────────────────────────────────
FROM deps AS build
WORKDIR /app
COPY . .
RUN npm run build

# ─── Exécution ──────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS runtime
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json

COPY --from=build /app/packages/domain/package.json packages/domain/package.json
COPY --from=build /app/packages/domain/dist packages/domain/dist

COPY --from=build /app/packages/db/package.json packages/db/package.json
COPY --from=build /app/packages/db/prisma.config.ts packages/db/prisma.config.ts
COPY --from=build /app/packages/db/prisma packages/db/prisma
COPY --from=build /app/packages/db/dist packages/db/dist

COPY --from=build /app/apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/assets apps/api/assets

COPY --from=build /app/apps/web/package.json apps/web/package.json
COPY --from=build /app/apps/web/dist apps/web/dist

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:4000/api/health || exit 1

# Applique les migrations puis démarre l'API (qui sert aussi le front compilé).
CMD ["sh", "-c", "cd /app/packages/db && /app/node_modules/.bin/prisma migrate deploy && cd /app && exec node apps/api/dist/server.js"]
