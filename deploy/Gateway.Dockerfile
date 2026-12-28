FROM node:26.15.1-bookworm-slim AS build
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM node:26.15.1-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/gateway
COPY gateway/package*.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund && npm cache clean --force \
 && install -d -m 0700 -o 1000 -g 1000 /var/lib/ruler-web
COPY gateway/src/ ./src/
COPY --from=build /app/web/dist/ /app/web/dist/
USER 1000:1000
CMD ["node","src/server.mjs"]
