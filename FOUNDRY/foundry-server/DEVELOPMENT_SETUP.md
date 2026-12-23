# Development Setup — Foundry Education Server (Stage A)

## Prerequisites
- Node.js v20+ or v22+
- npm or bun

## Local Installation & Execution

1. Navigate to the server directory:
   ```bash
   cd foundry-server
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Copy environment template:
   ```bash
   cp .env.example .env
   ```

4. Run database migrations and start development server:
   ```bash
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```

The server listens on `http://localhost:4000` by default.

## Docker Deployment

To run with PostgreSQL and the server container:
```bash
docker-compose up --build
```
