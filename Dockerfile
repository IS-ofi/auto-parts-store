FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY packages ./packages
COPY scripts/migrate.js scripts/indexes.js scripts/seed-mongo.js ./scripts/
COPY --chmod=755 docker-entrypoint.sh ./
# SHA задеплоєного коміту: його віддає GET /version
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
