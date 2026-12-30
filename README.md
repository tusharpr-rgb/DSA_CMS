# MSI-CMAS

MSI-CMAS is one central MSI platform with department-owned workspaces and shared identity, role access, audit and data foundations. The UI uses the supplied MSI logo and official red/navy palette, with 3 px component corners and restrained motion.

## Project structure

- `src/app/` — Next.js pages and API routes.
- `src/components/common/` — reusable interface components.
- `src/modules/departments/<code>/` — one folder per department, with its own module metadata, work categories and workflow configuration.
- `src/lib/` — shared database, session and department-access services.
- `db/` — PostgreSQL schema and migration-safe bootstrap.
- `exit-service/` — Python FastAPI service for exit cases, clearance workflow, private attachments, email templates, and PDF/DOCX downloads. DSA remains the identity provider and Next.js proxies signed, short-lived actor assertions to this internal service.
- `public/brand/` — cropped copies of the supplied MSI brand marks.

Department folders are prepared for Business Development & Commercial (BDC), Engineering & Design (ENG), PMO, Projects (PRJ), Service/O&M/AMC (SVC), Supply Chain (SCM), Finance (FIN), HR & Administration (HRA), Legal & Contracts (LEG), and Digital Systems & Automation (DSA). HR & Administration is the only active department work module in this phase. Other departments have a request queue and an unconfigured workspace placeholder until their workflow is approved.

## Access model

- Super Admin and Director have platform-wide access to departments, accounts, roles and requests.
- Department Head and Department Administrator roles are assigned to a department; role and request access is checked again in the API.
- HR users can use the HR work queue. Other department users currently submit and respond to department requests.
- Department users enroll a separate Authenticator key for their department at first sign-in; codes cannot be reused. Platform-wide roles bypass department Authenticator prompts.
- Department access assignments and work changes are recorded in the append-only audit trail.

## Run locally

Requirements: Node.js 22+, npm, Python 3.12+, and Docker Desktop. The Authenticator QR is generated locally from the pending enrollment secret; the secret is not sent to an external QR service.

1. Copy `.env.example` to `.env.local`, then set a private initial administrator password, a random `SESSION_SECRET`, and a separate random `EXIT_SERVICE_SECRET` (each at least 32 characters). The seeded administrator email is the email supplied for this project. To create local demo users, set `DEMO_USERS=true` and a private `DEMO_USER_PASSWORD` of at least 12 characters.
2. Start PostgreSQL with `docker compose --env-file .env.local up -d postgres`. If port 5432 is in use, set `POSTGRES_HOST_PORT` to a free local port and update `DATABASE_URL` to match.
3. Run `npm ci` and `npm run db:init` from the project folder.
4. Install the Python dependencies once from the repository root: `python -m pip install -r exit-service/requirements.txt`. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000); that command starts Next.js and the Exit Process service together. The browser uses the Next.js app on port 3000; the Python service stays internal to the app. Use `npm run dev:next` only when you intentionally want Next.js without Exit Process.

## Sign-in setup

Accounts are created by an MSI administrator in People & roles; public self-signup is disabled so users cannot assign themselves department access. Password sign-in and Google sign-in both require department Authenticator verification. First sign-in shows a private QR code that can be scanned with Google Authenticator.

To enable Google sign-in locally, create a Google OAuth 2.0 Web application client. Add `http://localhost:3000/api/auth/google/callback` as an authorized redirect URI, then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local`. Google OAuth app verification and publishing are managed in Google Cloud Console; local sign-in only works for accounts Google permits under the consent screen configuration.

To use the production Docker images, run `docker compose --env-file .env.local up --build -d`. Ensure the DSA database schema has been initialized before opening the app. PostgreSQL data, request attachments, and exit attachments are stored in separate named Docker volumes. Configure the optional `EXIT_SMTP_*` variables to enable exit notifications; delivery failures are recorded in the Exit Process email-delivery view. The FastAPI service is not published to the host and is reachable only through the authenticated Next.js gateway. Password reset links are available only for local development.

The Exit Process workspace is available to HR users with HR-workspace read access and DSA platform administrators. HRA department heads can grant or revoke narrowly scoped Exit Process access for other active company users through People & roles; this preserves their other department roles. Employees can submit at `/exit-form` and check progress at `/track`; staff use the existing DSA sign-in. Exit attachments are private and can be retrieved only through an authorized API route. PDF and DOCX downloads include the official Exit & No Dues (`MSIPL/OPS/020/1`), Duties Handover (`MSIPL/OPS/019/1`), and Asset Handover (`MSIPL/OPS/064/1`) forms.

After pulling schema changes, run `npm run db:init` before starting the application so department access and Exit Process grants are initialized.

## Scope and rollout

This phase provides the shared platform shell, MSI login, central account and role provisioning, department-scoped request intake, request attachments, HR work creation and progress updates, encrypted per-department Authenticator enrollment, platform audit records, PostgreSQL-backed sessions, and demo user seeds. Department-specific workflows beyond HR, employee master data, payroll, external identity provider, outbound notifications and backup operations require company rules and credentials before production rollout. Demo accounts are synthetic.

Do not commit `.env.local`, private keys, passwords or real employee records.
