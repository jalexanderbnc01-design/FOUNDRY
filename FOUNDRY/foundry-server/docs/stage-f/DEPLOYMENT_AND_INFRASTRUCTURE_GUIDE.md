# DEPLOYMENT & INFRASTRUCTURE GUIDE
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Overview

The Foundry Education Server is designed as a self-contained, high-performance Node.js service utilizing native SQLite WAL persistence. It can be deployed via Docker containers, Kubernetes pods, or bare-metal systemd services.

Because SQLite operates on local filesystem storage, the server requires durable, non-networked volume mounts (e.g., local NVMe/SSD or block storage; network filesystems like NFS or SMB must be avoided to prevent WAL locking corruption).

---

### 2. Containerized Deployment (Docker)

#### Multi-Stage `Dockerfile` Overview
The included Dockerfile compiles TypeScript in a build stage and produces an optimized runtime image executing as an unprivileged `foundry` user:

```dockerfile
# Build Stage
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
RUN npm run build

# Production Runtime
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    SERVER_MODE=production \
    PORT=3000
COPY package*.json ./
RUN npm ci --omit=dev && addgroup -S foundry && adduser -S foundry -G foundry
COPY --from=builder /app/dist ./dist
RUN mkdir -p data/uploads data/backups && chown -R foundry:foundry /app
USER foundry
EXPOSE 3000
CMD ["node", "dist/src/server.js"]
```

#### Docker Compose Orchestration (`docker-compose.yml`)
```yaml
version: '3.8'

services:
  education-server:
    build: .
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - PORT=3000
      - NODE_ENV=production
      - SERVER_MODE=production
      - SQLITE_DB_PATH=/app/data/foundry.sqlite
      - UPLOADS_DIR=/app/data/uploads
      - BACKUP_DIR=/app/data/backups
      - JWT_SECRET=YourProductionSecretAtLeast32CharactersLong!
      - CORS_ORIGINS=https://admin.foundry.edu,https://educator.foundry.edu,https://school.foundry.edu
    volumes:
      - foundry-data:/app/data
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/health"]
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 5s

volumes:
  foundry-data:
    driver: local
```

---

### 3. Reverse Proxy Configuration (Nginx)

When deploying behind an Nginx reverse proxy, ensure standard proxy headers are preserved:

```nginx
server {
    listen 443 ssl http2;
    server_name education.foundry.edu;

    ssl_certificate /etc/letsencrypt/live/education.foundry.edu/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/education.foundry.edu/privkey.pem;

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

---

### 4. Systemd Service Configuration (Bare Metal / VM)

`/etc/systemd/system/foundry-server.service`:
```ini
[Unit]
Description=Foundry Education Server Backend
After=network.target

[Service]
Type=simple
User=foundry
WorkingDirectory=/opt/foundry-server
Environment=NODE_ENV=production
Environment=SERVER_MODE=production
Environment=PORT=3000
Environment=SQLITE_DB_PATH=/opt/foundry-server/data/foundry.sqlite
Environment=UPLOADS_DIR=/opt/foundry-server/data/uploads
Environment=BACKUP_DIR=/opt/foundry-server/data/backups
EnvironmentFile=/etc/foundry/server.env
ExecStart=/usr/bin/node /opt/foundry-server/dist/src/server.js
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

---

### 5. Production Startup Guardrails

The server performs strict pre-flight environment checks during boot:
1. If `SERVER_MODE=production`, `JWT_SECRET` must be set and must be at least 32 characters long. Failing this check aborts startup immediately with code 1.
2. The demo reset endpoint (`POST /api/v1/demo/reset`) is disabled and responds with HTTP 403.
3. CORS configuration requires explicit domain entries; wildcard `*` is rejected in production mode.
