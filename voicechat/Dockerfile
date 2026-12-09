# syntax=docker/dockerfile:1

# ---- build: install everything, build the web app and the server bundle ----
FROM node:24-slim AS build
WORKDIR /app
# Native modules (better-sqlite3, @node-rs/argon2) ship prebuilt binaries, so no compilers are needed.
COPY package.json package-lock.json .npmrc ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY web web
RUN npm run build -w web && npm run build -w server && npm prune --omit=dev

# ---- runtime: just the server bundle, its dependencies and the built web app ----
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/voicechat.db \
    WEB_DIST=/app/web/dist
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/server/package.json server/
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server/dist/index.js"]
