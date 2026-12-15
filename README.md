# MSI-CMAS

MSI-CMAS is one central MSI platform with department-owned workspaces and shared identity, role access, audit and data foundations. The UI uses the supplied MSI logo and official red/navy palette, with 3 px component corners and restrained motion.

## Project structure

- `src/app/` — Next.js pages and API routes.
- `src/components/common/` — reusable interface components.
- `src/modules/departments/<code>/` — one folder per department, with its own module metadata, work categories and workflow configuration.
- `src/lib/` — shared database, session and department-access services.
- `db/` — PostgreSQL schema and migration-safe bootstrap.
- `public/brand/` — cropped copies of the supplied MSI brand marks.

Department folders are prepared for Business Development & Commercial (BDC), Engineering & Design (ENG), PMO, Projects (PRJ), Service/O&M/AMC (SVC), Supply Chain (SCM), Finance (FIN), HR & Administration (HRA), Legal & Contracts (LEG), and Digital Systems & Automation (DSA). HR & Administration is the only active department work module in this phase. Other departments have a request queue and an unconfigured workspace placeholder until their workflow is approved.

## Access model

- Super Admin and Director have platform-wide access to departments, accounts, roles and requests.
- Department Head and Department Administrator roles are assigned to a department; role and request access is checked again in the API.
- HR users can use the HR work queue. Other department users currently submit and respond to department requests.
- Department users enroll a separate Authenticator key for their department at first sign-in; codes cannot be reused. Platform-wide roles bypass department Authenticator prompts.
- Department access assignments and work changes are recorded in the append-only audit trail.

## Run locally

Requirements: Node.js 22+, npm, Python 3 with `qrcode==8.2`, and Docker Desktop. The Authenticator QR is generated locally from the pending enrollment secret; the secret is not sent to an external QR service.

1. Copy `.env.example` to `.env.local`, then set a private initial administrator password and a random `SESSION_SECRET` of at least 32 characters. The seeded administrator email is the email supplied for this project. To create local demo users, set `DEMO_USERS=true` and a private `DEMO_USER_PASSWORD` of at least 12 characters.
2. Start PostgreSQL with `docker compose --env-file .env.local up -d postgres`. If port 5432 is in use, set `POSTGRES_HOST_PORT` to a free local port and update `DATABASE_URL` to match.
3. Run `npm ci` and `npm run db:init` from the project folder.
4. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000).

To use the production Docker image, run `docker compose --env-file .env.local up --build -d`. Ensure the database schema has been initialized before opening the app. PostgreSQL data and request attachments are stored in named Docker volumes. Password reset links are available only for local development; outbound email is not configured.

## Scope and rollout

This phase provides the shared platform shell, MSI login, central account and role provisioning, department-scoped request intake, request attachments, HR work creation and progress updates, encrypted per-department Authenticator enrollment, platform audit records, PostgreSQL-backed sessions, and demo user seeds. Department-specific workflows beyond HR, employee master data, payroll, external identity provider, outbound notifications and backup operations require company rules and credentials before production rollout. Demo accounts are synthetic.

Do not commit `.env.local`, private keys, passwords or real employee records.
