FROM node:24-bookworm-slim AS node-base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/participant-photos \
    && chown node:node /app /app/participant-photos \
    && chmod 700 /app/participant-photos
USER node

FROM node-base AS dependencies
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps/backend/package.json apps/backend/
COPY --chown=node:node apps/frontend/package.json apps/frontend/
COPY --chown=node:node packages/shared/package.json packages/shared/
RUN npm ci

FROM dependencies AS dev
COPY --chown=node:node . .
RUN npm run db:generate && npm run build -w @friedlwichteln/shared

FROM dev AS build
RUN npm run build

FROM node-base AS migration
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps/backend/package.json apps/backend/
COPY --chown=node:node apps/frontend/package.json apps/frontend/
COPY --chown=node:node packages/shared/package.json packages/shared/
RUN npm ci --omit=dev && test -x node_modules/.bin/prisma
COPY --chown=node:node apps/backend/prisma apps/backend/prisma
CMD ["npm", "run", "db:migrate"]

FROM node-base AS backend
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps/backend/package.json apps/backend/
COPY --chown=node:node apps/frontend/package.json apps/frontend/
COPY --chown=node:node packages/shared/package.json packages/shared/
# An optional peer of @prisma/client retains the CLI even when dev dependencies are omitted.
RUN npm ci --omit=dev \
    && rm -rf node_modules/prisma node_modules/@prisma/config node_modules/deepmerge-ts node_modules/effect
COPY --chown=node:node --from=build /app/node_modules/.prisma/client node_modules/.prisma/client
COPY --chown=node:node --from=build /app/apps/backend/dist apps/backend/dist
COPY --chown=node:node --from=build /app/packages/shared/dist packages/shared/dist
RUN node -e "new (require('@prisma/client').PrismaClient)(); require('sharp')"
CMD ["node", "apps/backend/dist/server.js"]

FROM caddy:2-alpine AS gateway
RUN addgroup -S app && adduser -S -G app app && chown -R app:app /data /config
COPY --from=build /app/apps/frontend/dist /srv
COPY infrastructure/caddy/Caddyfile /etc/caddy/Caddyfile
USER app
