FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm install
COPY src ./src
COPY OPENAPI.yaml ./OPENAPI.yaml
RUN npm run build && \
    mkdir -p dist/src/database/migrations && \
    cp src/database/migrations/*.sql dist/src/database/migrations/

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV DATABASE_DRIVER=sqlite
ENV SQLITE_DB_PATH=/app/data/foundry_education.db
ENV BACKUP_DIR=/app/data/backups
ENV UPLOADS_DIR=/app/data/uploads

COPY package*.json ./
RUN npm install --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/OPENAPI.yaml ./OPENAPI.yaml

RUN mkdir -p /app/data/uploads /app/data/backups && chown -R node:node /app
USER node

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/src/server.js"]
