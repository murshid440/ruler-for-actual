FROM node:26.15.1-bookworm-slim AS build
WORKDIR /app/ledger
COPY ledger/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY ledger/tsconfig.json ./
COPY ledger/src/ ./src/
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
 && node -e "require('better-sqlite3')(':memory:').close()"

FROM node:26.15.1-bookworm-slim
ENV NODE_ENV=production HOME=/var/lib/ruler-ledger
WORKDIR /app/ledger
RUN groupadd -g 10001 ruler-ledger && useradd -M -u 10001 -g 10001 -s /usr/sbin/nologin ruler-ledger \
 && install -d -m 0700 -o 10001 -g 10001 /var/lib/ruler-ledger
COPY --from=build /app/ledger/package*.json ./
COPY --from=build /app/ledger/dist/ ./dist/
COPY --from=build /app/ledger/node_modules/ ./node_modules/
USER 10001:10001
CMD ["node","dist/index.js"]
