# Deployment Guide

## 1. Prerequisites

- Node.js 22+ and npm
- Python 3.12+ and `exit-service/requirements.txt` (local dev only; Docker image installs it)
- Docker Desktop (PostgreSQL, optional full Docker deploy)
- A filled `.env.local` (see `INTEGRATION_GUIDE.md`)

## 2. Local development

```bash
cp .env.example .env.local        # then edit values
docker compose --env-file .env.local up -d postgres
npm ci
python -m pip install -r exit-service/requirements.txt
npm run db:init
npm run dev
```

Open http://localhost:3000.

`npm run dev` (`scripts/dev.mjs`) starts two processes:

- FastAPI Exit service: `http://127.0.0.1:8000` (internal, not opened in the browser)
- Next.js dev server: `http://127.0.0.1:3000`

Use `npm run dev:next` to run only Next.js (the Exit Process workspace then needs the Exit service running separately).

Notes:

- The sample `.env.local` uses `POSTGRES_HOST_PORT=55432` and `DATABASE_URL=postgresql://msi:...@127.0.0.1:55432/msi_cmas`. Keep the port in `DATABASE_URL` equal to `POSTGRES_HOST_PORT`.
- `npm run seed:demo` re-seeds demo users without touching other data.
- If port 3000 or 8000 is busy, set `DEV_PORT` / `EXIT_SERVICE_PORT` and update `EXIT_SERVICE_URL`.

## 3. Production build check

```bash
npm run typecheck
npm run build
npm run start
```

The Next.js production server listens on port 3000. Do not run `npm run build` while `next dev` uses the same `.next` folder; stop the dev server or build in a separate checkout/container.

## 4. Docker Compose deployment

```bash
docker compose --env-file .env.local up --build -d
```

Services:

| Service | Image / build | Host port | Notes |
| --- | --- | --- | --- |
| `postgres` | `postgres:18-alpine` | `127.0.0.1:${POSTGRES_HOST_PORT:-5432}` | Volume `msi-cmas-postgres` |
| `app` | `Dockerfile` (Next.js) | `127.0.0.1:${APP_HOST_PORT:-3000}` | Volume `msi-cmas-request-documents` at `/app/uploads` |
| `exit-service` | `exit-service/Dockerfile` | `127.0.0.1:${EXIT_SERVICE_HOST_PORT:-8000}` (internal) | Volume `msi-cmas-exit-uploads` |

Before first start, initialize the schema. The app container does not run migrations automatically:

```bash
docker compose --env-file .env.local up -d postgres
docker compose --env-file .env.local run --rm app npm run db:init
docker compose --env-file .env.local up -d
```

Set `NODE_ENV=production` (already set in compose), `NEXT_PUBLIC_DEMO_MODE=false`, `DEMO_USERS=false`, `ALLOW_LOCAL_PASSWORD_RESET_LINK=false`, strong `SESSION_SECRET` and `EXIT_SERVICE_SECRET`, and `INITIAL_ADMIN_PASSWORD` for init. Use TLS termination (reverse proxy) in front of port 3000 and set `APP_URL` to the public HTTPS URL.

## 5. Environment variables reference

Core: `DATABASE_URL`, `SESSION_SECRET`, `EXIT_SERVICE_SECRET`, `EXIT_SERVICE_URL`, `EXIT_STORAGE_PATH`, `APP_URL`.
Seed/init: `INITIAL_ADMIN_*`, `DEMO_USERS`, `DEMO_USER_PASSWORD`, `NEXT_PUBLIC_DEMO_MODE`, `ALLOW_LOCAL_PASSWORD_RESET_LINK`.
Postgres container: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST_PORT`.
Integration: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `EXIT_SMTP_*`, `SMTP_*`, `MAIL_FROM`.

## 6. Post-deploy verification

1. `GET /login` returns 200.
2. Sign in as Super Admin.
3. Open DSA Admin → Workflow Builder; confirm 3 seeded workflows, versions and no validation errors.
4. Open `/exit-process`; confirm Exit cases load and the progress diagram renders.
5. Sign in as a non-HRA demo employee; confirm Exit tabs and `/api/workflows/context?module=exit` are blocked.
6. Check `/api/workflows/summary` returns counts.
7. Check exit-service health: `http://127.0.0.1:8000/healthz` (or `docker compose ps` healthy).

## 7. Backup and restore

- Database: `pg_dump` on a schedule; restore with `psql`. Include `audit_events` (append-only) and workflow tables.
- Request documents volume: `msi-cmas-request-documents`.
- Exit uploads volume: `msi-cmas-exit-uploads`.
- Secrets live in `.env.local` or the deployment secret store; back them up separately.

## 8. Operational notes

- Workflow runs are synchronous in the API request. Long wait/escalation steps are recorded as waiting states, not resumed by a background worker.
- The Exit Process service remains a separate process behind the Next.js proxy. A single-process consolidation is not implemented.
- Do not enable demo seeds or local password reset links in production.
