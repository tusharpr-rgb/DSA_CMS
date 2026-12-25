# Test Report

Date: 17 December 2026
Scope: MSI-CMAS platform upgrades, including the central Workflow Builder and workflow engine.

## 1. Checks run

| Check | Result | Notes |
| --- | --- | --- |
| `npx tsc --noEmit` | Pass (exit 0) | Run after all workflow UI and API changes, including the `app-shell.tsx` tab-filter name fix |
| `npm run db:init` (schema + seed) | Pass (exit 0) | Applied `db/schema.sql` including `workflow_*` tables |
| Runtime API test script (admin + role accounts) | Pass | Results below |
| Production build `npm run build` | Not run | Dev server held `.next`; run after stopping the dev server |
| Browser visual review | Not done | The UI was not visually inspected in a browser; pages and interactions were verified through typecheck and API calls only |

## 2. Runtime API results (against local Next.js dev server + PostgreSQL)

| Scenario | Expected | Observed |
| --- | --- | --- |
| Admin login (`POST /api/auth/login`) | 200 | 200 |
| `GET /api/workflows` as admin | Seeded workflows listed | 3 workflows: Employee Exit Clearance, Department Automation Request, HR Task Review |
| `GET /api/workflows/context?module=exit` as admin | 200, 12 nodes | 200, 12 nodes |
| Exit workflow test run (`POST /api/workflows/.../test`) | Completes, auto-approves | `completed`, 43 log entries, 12 node states |
| Publish exit workflow | New version | Version 2 created with change note |
| `GET /versions` | Lists versions | Returned versions |
| `GET /executions` | Lists runs | Returned executions |
| Start live execution | Pauses at first human node | `waiting` at "HR verification" |
| Approve waiting step | Advances to next human node | `waiting` at "Reporting manager clearance" |
| `GET /api/workflows/summary` | Counts + recent | Returned expected shape |
| Create temp workflow, update, test condition, delete | Works end-to-end | Created; condition routed high amount to approval branch and skipped the other branch; deleted |
| Finance employee (`demo.fin.employee`) list + context exit | Exit hidden, context 403 | 403 on context; exit workflow not listed |
| Finance employee `PUT` workflow / summary | 403 | 403 |
| HRA head (`demo.hra.head`) exit context | 200, sanitized | 200, no technical `permissions` field in node config |
| HRA head `PUT` workflow | 403 | 403 |
| Pages `/login`, `/`, `/exit-process` | 200 | `/login` 200 (others were checked earlier; `/exit-process` requires session) |

Test login payload: `POST /api/auth/login` with `{ email, password }`. Session cookie name: `msi_cmas_session`.

## 3. Workflow engine coverage (from typecheck and runtime test)

- Start/End and linear edges: verified in default workflows.
- Condition node: verified high-value branch goes to approval and the other branch is skipped.
- Parallel + Merge: present in Exit workflow (IT/Store/Finance) and DSA request workflow; engine fans out and joins.
- Human approval wait + resume: verified live execution paused at HR verification, then advanced after approve.
- Version pinning: resume reloads the execution's `version_id` snapshot; publishing a new version does not alter the running execution.
- Validation: publish rejects errors (no Start, disconnected nodes, missing End); warnings reported for missing owners/outgoing connections.
- Error handling: `simulateFailure` and retry settings exist on API nodes; failed state and error log path implemented (not covered by a dedicated runtime case).

## 4. Test side effects in the local database

The runtime test created data in the local database:

- Exit workflow has an extra published version 2 with change note "Test publish"; `active_version_id` points to it.
- Several test and live executions with logs exist for test scenarios.
- The temporary "Temp Test Flow" workflow was deleted through the API.

Cleanup was attempted at the end of the session, but Docker Desktop was stopped, so PostgreSQL was unreachable. To clean up:

```sql
delete from workflow_executions where triggered_by_name = 'MSI Platform Administrator';
delete from workflow_versions where change_note = 'Test publish';
update workflow_definitions w
  set active_version_id = v.id, published_at = v.created_at
  from workflow_versions v
  where v.workflow_id = w.id and v.version = 1
    and w.name = 'Employee Exit Clearance';
```

Restart PostgreSQL first: `docker compose --env-file .env.local up -d postgres`.

## 5. Not verified / pending

- UI visual review of the Workflow Builder canvas, inspector, contextual diagrams, dashboard overview and permission-filtered menus. The user should open these screens and confirm layout and interactions.
- Google sign-in, Gemini diagram generation and SMTP email delivery: blocked by missing external credentials (`GOOGLE_CLIENT_ID/SECRET`, `GEMINI_API_KEY`, `EXIT_SMTP_*`, `SMTP_*`).
- Production build (`npm run build`) and `npm run start`.
- Full Docker Compose production stack.
- Single-port consolidation of the Exit Process service (still a separate Python process behind the Next.js proxy).
- FastAPI exit-service test suite (`pytest` in `exit-service/tests`) was not re-run in this session.
