# External Integration Guide

This guide lists every external integration, the environment variables it needs, how to obtain credentials, how the app behaves without them, and how to verify each one.

## 1. Environment file

Copy `.env.example` to `.env.local` and fill values there. Never commit `.env.local`. Required core variables:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `SESSION_SECRET` | Signs session cookies (min 32 chars) |
| `EXIT_SERVICE_SECRET` | Signs actor assertions sent to the Python Exit service (min 32 chars, different from session secret) |
| `EXIT_SERVICE_URL` | Base URL of the Exit service (`http://127.0.0.1:8000` locally) |
| `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` / `INITIAL_ADMIN_NAME` | First Super Admin, used by `npm run db:init` |

## 2. Google Workspace sign-in

Code: `src/app/api/auth/google/start/route.ts`, `src/app/api/auth/google/callback/route.ts`.

Environment:

```
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=          # optional; default <origin>/api/auth/google/callback
```

Setup:

1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Authorized redirect URI: `http://localhost:3000/api/auth/google/callback` (and the production URL).
3. Copy client ID and secret into `.env.local` and restart the app.

Behavior: the start route requests `openid email profile` with `hd=msi.com.np`, stores a random `state` in an httpOnly cookie for 10 minutes, and the callback verifies the state and the email domain before creating a session. Without credentials, clicking Google sign-in redirects to `/login?google=soon` and shows "coming soon".

Verification: open `/api/auth/google/start` in a browser; with valid keys it redirects to Google, otherwise to `/login?google=soon`.

## 3. Gemini workflow diagrams

Code: `src/app/api/department-requests/[requestId]/diagram/route.ts` (uses `@google/genai`-style REST call to Gemini when configured).

Environment:

```
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
```

Setup: Google AI Studio → Get API key.

Behavior: when a DSA request has no saved diagram, the route asks Gemini to produce a workflow diagram JSON from the request title, type and description. Without a key or on API failure, it uses the built-in template and records the source as template.

Verification: open a DSA request with no diagram; the diagram panel shows the source (`gemini` or `template`).

## 4. Exit Process email SMTP

Code: `exit-service/app/notifications.py`; UI in Exit Process → Email / Email Delivery (HRA) and Email Templates / Delivery (DSA).

Environment:

```
EXIT_SMTP_HOST=
EXIT_SMTP_PORT=587
EXIT_SMTP_USER=
EXIT_SMTP_PASSWORD=
EXIT_SMTP_FROM=
```

Behavior: when `EXIT_SMTP_HOST` is empty, sending is skipped and the delivery is recorded as skipped in the delivery log. In-app notifications still work.

## 5. DSA request notification SMTP

Code: DSA request notification helpers in the main app.

Environment:

```
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
MAIL_FROM=
APP_URL=            # public URL used for links in emails
```

Behavior: in-app notifications always work. Email is sent through `nodemailer` when `SMTP_HOST` is set; failures are logged.

## 6. Exit Process FastAPI service

- Proxy: `src/app/api/exit/[...path]/route.ts` adds the signed actor header and forwards to `EXIT_SERVICE_URL` (Docker: `http://exit-service:8000`).
- Storage: `EXIT_STORAGE_PATH` for private attachments (Docker volume `msi-cmas-exit-uploads`).
- Local dev: `npm run dev` starts uvicorn on `127.0.0.1:8000` using Python from `PATH` (`python`, `py` or `python3`). Install once with `python -m pip install -r exit-service/requirements.txt`.
- Health check: `GET http://127.0.0.1:8000/healthz`.

## 7. Workflow engine external actions

Workflow node types `api_integration`, `email`, `notification` and `ai_action` are configured per node in the builder.

- `api_integration`: set `integrationKey`/`endpoint`, `method`, `retries`, optional `timeoutHours` and `simulateFailure`. In the current engine build, API nodes are simulated through the log/state machine (retries and simulated failure are exercised), not live HTTP calls from user input. Do not point automatic actions at untrusted URLs.
- `ai_action`: records the configured prompt and model. Live model calls require `GEMINI_API_KEY` at the integration layer.
- `email` / `notification`: use the SMTP settings above when mail is enabled; otherwise they are recorded as simulated.

## 8. Demo seeding

- `DEMO_USERS=true` and `DEMO_USER_PASSWORD` (min 12 chars) create `demo.<dept>.head|admin|employee@msi.com.np` for all 10 departments on `npm run db:init` or `npm run seed:demo`.
- `NEXT_PUBLIC_DEMO_MODE` only affects client demo hints. Disable both in production.
- Demo accounts are synthetic. Never load real employee data into demo seeds.

## 9. Integration center checklist

| Integration | Env vars | Status without credentials |
| --- | --- | --- |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, optional `GOOGLE_REDIRECT_URI` | Button shows "coming soon" (`/login?google=soon`) |
| Gemini diagrams | `GEMINI_API_KEY`, optional `GEMINI_MODEL` | Built-in template diagram |
| Exit SMTP | `EXIT_SMTP_*` | Email skipped, delivery logged |
| DSA SMTP | `SMTP_*`, `MAIL_FROM`, `APP_URL` | In-app notification only |
| Exit service | `EXIT_SERVICE_URL`, `EXIT_SERVICE_SECRET` | Deterministic exit features show service unavailable |
| PostgreSQL | `DATABASE_URL` | JSON mock fallback in local only; not for production |
