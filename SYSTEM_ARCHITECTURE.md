# MSI-CMAS System Architecture

## 1. Overview

MSI-CMAS is one central Next.js application with department-owned workspaces, shared sign-in, role and department access checks, an audit trail, and a PostgreSQL database.

There are two runtime applications that work as one product:

| Part | Path | Port | Role |
| --- | --- | --- | --- |
| Main app | `src/` (Next.js 16 App Router) | `127.0.0.1:3000` | All UI, API routes, auth, workflow engine, platform data |
| Exit Process service | `exit-service/` (FastAPI, Python 3.12) | `127.0.0.1:8000` (internal) | Exit cases, clearance stages, private attachments, exit email templates, PDF/DOCX forms |

The browser only talks to the Next.js app on port 3000. All requests to the Exit Process service go through the authenticated proxy route `src/app/api/exit/[...path]/route.ts`, which forwards a signed, short-lived actor assertion. In Docker the exit service is not published to the host; locally `npm run dev` starts both processes.

## 2. Main app layers

```
Browser (React client components)
   │
   ├─ Pages: src/app/page.tsx, /login, /exit-process, /exit-form/[token], /track, /workspace/[dept]/[tab]
   │
   ├─ UI components: src/components/*.tsx
   │    app-shell, dsa-admin-panel, workflow-builder, workflow-context,
   │    exit-process-workspace, department-requests, user-access-panel, quick-access, ...
   │
   ├─ API routes: src/app/api/**/route.ts
   │    auth/*, workflows/*, department-requests/*, departments/*, platform/*, exit/[...path]
   │
   └─ Services: src/lib/*.ts
        auth.ts, db.ts, workflow-types.ts, workflow-engine.ts,
        workflow-store.ts, workflow-auth.ts, workflow-api.ts,
        workspace-navigation.ts, email/notification helpers
```

- `src/lib/auth.ts` creates and reads the signed session cookie (`msi_cmas_session`), checks permissions, and holds the role helpers.
- `src/lib/db.ts` returns the PostgreSQL pool (`pg`) for `DATABASE_URL`. If the database is not reachable, it falls back to the JSON mock database (`src/lib/json-mock-db.ts`) only for local resilience; production data must be in PostgreSQL.
- `db/schema.sql` is the single schema source. `npm run db:init` applies it and seeds organization, departments, roles, the initial Super Admin and optional demo users.

## 3. Workflow engine (central)

The Workflow Builder and engine live in the main app and share the main PostgreSQL database. They do not duplicate the FastAPI exit workflow; the exit workflow is one module definition in the central engine.

### Files

| File | Purpose |
| --- | --- |
| `src/lib/workflow-types.ts` | 20 node types, config schema, normalization (`normalizeDefinition`), validation (`validateWorkflow`), auto layout, legacy type mapping |
| `src/lib/workflow-engine.ts` | Pure execution engine `runWorkflow(...)`: graph traversal, conditions, branch, parallel/merge, wait, notifications/email, API retry and simulated failure, AI action, data update, assignment, escalation, human wait and resume |
| `src/lib/workflow-store.ts` | PostgreSQL persistence: schema ensure, default seeds, CRUD, publish/versioning, activate, test/live executions, resume action, summary, audit logging |
| `src/lib/workflow-auth.ts` | `isWorkflowAdmin`, `isExitWorkflowViewer`, `canViewWorkflowModule`, `isExitPlatformAdmin` |
| `src/lib/workflow-api.ts` | `publicDefinition` sanitizer, `deriveExitProgress` (exit case status → node states) |
| `src/components/workflow-builder.tsx` | Central visual builder (`WorkflowBuilder`, alias `WorkflowBuilderEditor`) |
| `src/components/workflow-context.tsx` | Reusable diagrams: `WorkflowProgressDiagram`, `WorkflowDependencyGraph`, `ApprovalTimeline`, `WorkflowExecutionViewer`, `WorkflowOverview` |

### Data model

- `workflow_definitions`: current editable definition (`definition` jsonb = `{nodes, edges}`), module, department code, status (`draft` / `published` / `archived`), `is_active`, pointer to `active_version_id`.
- `workflow_versions`: immutable published snapshots with version number, change note, publisher. Publishing always inserts a new version.
- `workflow_executions`: one run (test or live), mode, status (`running` / `waiting` / `completed` / `failed` / `cancelled`), pinned `version_id` and `version_number`, context, `node_states`, pending node/owner.
- `workflow_execution_logs`: per-node ordered log entries with level (`info` / `success` / `warning` / `error`).

### Execution model

1. A run starts at the `start` node and walks edges.
2. In **test mode** human nodes auto-approve so a full path can be checked immediately. In **live mode** human nodes pause the execution as `waiting`, recording pending node and owner.
3. Resume uses `POST /api/workflows/executions/[executionId]/action` with `approve` or `reject`. The engine reloads the workflow definition from the execution's pinned `version_id` snapshot, so publishing a new version never changes a running execution.
4. Conditions compare `context` fields (`equals`, `not_equals`, `contains`, `greater_than`, `less_than`, `exists`) and choose the matching outgoing edge. Branch selects by case value. Parallel fans out; merge waits for incoming branches.
5. API nodes retry up to `retries`; `simulateFailure` forces a failure for testing. Failures mark the node `failed`, set execution `failed`, and write an error log.
6. Every state change is stored and an audit event (`workflow.published`, `workflow.activated`, `workflow.deactivated`, `workflow.execution.approve` / `reject`) is written to append-only `audit_events`.

### Default seeded workflows

`ensureDefaultWorkflows` seeds once per organization, published and active:

| Name | Module | Dept | Shape |
| --- | --- | --- | --- |
| Employee Exit Clearance | `exit` | HRA | Start → HR verification → manager approval → parallel IT/Store/Finance → merge → HR clearance → final approval → email → End (12 nodes, stage keys `hrver,mgr,it,store,fin,hr,ap`) |
| Department Automation Request | `department_request` | DSA | Intake approval → requirements → parallel approval/build → merge → testing → notify → End |
| HR Task Review | `hr_task` | HRA | Start → assignment → approval → notification → End |

## 4. Security model

- Session cookie is signed (JWT via `jose`) and verified on every API route. API routes check the session again; client visibility is not a security boundary.
- Platform roles (`super_admin`, `director`) get `platform.manage`. Department roles are scoped to a department via `user_roles.department_id`.
- Workflow administration is limited to `isWorkflowAdmin` (`platform.manage` or role `super_admin` / `director`).
- Non-admin context calls receive a sanitized definition: technical fields (permissions, endpoint, prompt, stage keys) are stripped by `publicDefinition`.
- Exit workflow visibility is limited to workflow admins and HRA `department_head` / `department_admin` (`isExitWorkflowViewer`). Other department users get 403 on `/api/workflows/context?module=exit` and cannot see Exit tabs.
- Department workspaces filter tabs by role (`visibleRoles`) and by department ownership (`src/lib/workspace-navigation.ts`, `src/components/app-shell.tsx`).

## 5. Integration center and configuration

- Google sign-in: `/api/auth/google/start` and `/api/auth/google/callback`. Without `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` the start route redirects to `/login?google=soon`.
- Gemini diagrams: DSA request diagram generation uses `GEMINI_API_KEY`; without it the built-in template is used.
- SMTP: exit notifications use `EXIT_SMTP_*`; DSA request notifications use `SMTP_*`. In-app notifications always work.
- Quick user access: `/api/auth/quick-access` and `/api/auth/return-admin` let a Super Admin temporarily view the app as another user, with an audit event and a saved original admin token.
- Exit Process access grants: `/api/platform/users/exit-access` lets HRA heads and platform admins grant or revoke Exit Process use without changing other department roles.

## 6. Known constraints

- The Exit Process logic still runs in `exit-service` (Python FastAPI) behind the Next.js proxy. The master prompt's "one runtime / one port" goal is not fully met: users see one port (3000), but two processes run.
- External credentials (Google OAuth, Gemini, SMTP) are not configured in this workspace.
- The workflow engine runs synchronously per request. `wait_delay` and escalations record the delay state but no background scheduler resumes them automatically yet; live human steps resume through the action endpoint.
