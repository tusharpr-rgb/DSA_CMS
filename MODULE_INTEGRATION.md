# Module Integration Guide

This document explains how the central modules connect: identity, workspaces, Exit Process, department requests, workflow engine and contextual diagrams.

## 1. Identity and session

1. Users sign in at `/login` through `POST /api/auth/login` (email + password, optional department Authenticator code via `/api/auth/mfa/enroll` and `/api/auth/mfa/qr`). Google sign-in starts at `/api/auth/google/start` when credentials are set.
2. `src/lib/auth.ts` writes the signed `msi_cmas_session` cookie. The session carries `userId`, `organizationId`, `departmentId`, `departmentCode`, `roleKey`, `name`, `email` and `permissions`.
3. `readSession()` is called at the start of every API route. `requireUserManagement()` guards people/role routes.
4. Super Admin quick access (`/api/auth/quick-access`) stores the original admin token in `msi_cmas_admin_session` and issues a session for another active user with `impersonatorId`. `/api/auth/return-admin` restores the admin session. Every quick-access open is audited as `auth.quick_access`.

## 2. Department workspaces and tabs

- Tabs and order live in `department_navigation` (jsonb per organization + department code), seeded from `src/data/workspace-navigation.json`. `/api/workspace-navigation` reads and saves them.
- `defaultWorkspaceTabs`, `normalizeWorkspaceTabs`, `filterWorkspaceTabsForRole`, `withoutForeignExitTabs` and `visibleWorkspaceTabs` in `src/lib/workspace-navigation.ts` decide what each user sees.
- `src/components/app-shell.tsx` applies `filterWorkspaceTabsForRole` to main and secondary tabs for the active role.
- HRA owns Exit Process. DSA sees Exit Process tabs only for platform admins. Other departments never get Exit tabs.
- Department admins can edit labels, order, icons and role visibility in the tab editor. HRA login does not show workflow/control tabs to HR employees.

## 3. Exit Process integration

### Backend

- FastAPI service in `exit-service/` handles exit cases, stages, private attachments, email templates/delivery and PDF/DOCX forms.
- The Next.js proxy `src/app/api/exit/[...path]/route.ts` authenticates the session, checks exit access, signs a short-lived actor assertion with `EXIT_SERVICE_SECRET` and forwards to `EXIT_SERVICE_URL`.
- Public employee routes: `/exit-form/[token]` (one-time invitation form) and `/track` (status tracking). Staff use `/exit-process` and the HRA/DSA workspace.

### Access grants

- `user_exit_process_access` grants Exit Process access to a user without changing their department roles. If the grant created an HRA `employee` membership, revoking the grant removes that membership again.
- `GET/POST /api/platform/users/exit-access` is available to platform admins and HRA heads.

### Workflow integration

- `src/components/exit-process-workspace.tsx` requests `GET /api/workflows/context?module=exit&status=<case status>`.
- The API returns the active published Exit workflow (sanitized for non-admins) and `nodeStates` from `deriveExitProgress`, which maps case status (`hr_verification`, `manager_clearance`, `departmental`, `hr_clearance`, `final_approval`, `completed`, `rejected`, `cancelled`, `returned`, `on_hold`) and stage keys (`hrver`, `mgr`, `it`, `store`, `fin`, `hr`, `ap`) onto the diagram.
- `WorkflowProgressDiagram` in `workflow-context.tsx` renders the contextual progress diagram. HR sees stage owner/department/status. DSA Super Admin additionally sees technical fields (stage keys, permissions).

## 4. Department requests and DSA requests

- `department_requests` + `department_request_documents` + `department_request_events` store request intake, attachments and activity.
- `/api/department-requests` lists and creates requests; `[requestId]` handles updates; `[requestId]/documents` stores private attachments; `[requestId]/diagram` returns or generates the flowchart (Gemini when `GEMINI_API_KEY` is set, built-in template otherwise).
- Request detail can show the contextual `WorkflowProgressDiagram` built from the Department Automation Request workflow.

## 5. Workflow engine API

All routes require a signed-in session. Admin-only routes call `isWorkflowAdmin` and return 403 otherwise.

| Method + path | Access | Purpose |
| --- | --- | --- |
| `GET /api/workflows` | any signed-in user; filtered | List workflows (non-admins: active published, visible modules, sanitized) |
| `POST /api/workflows` | workflow admin | Create workflow (draft) |
| `GET /api/workflows/[workflowId]` | filtered | Get workflow |
| `PUT /api/workflows/[workflowId]` | workflow admin | Save draft definition/name/module |
| `DELETE /api/workflows/[workflowId]` | workflow admin | Delete workflow and its versions/executions |
| `POST /api/workflows/[workflowId]/publish` | workflow admin | Validate and publish new immutable version |
| `POST /api/workflows/[workflowId]/activate` | workflow admin | Activate/deactivate published workflow |
| `GET /api/workflows/[workflowId]/versions` | workflow admin | List published versions |
| `POST /api/workflows/[workflowId]/test` | workflow admin | Run test execution (auto-approve, simulated) |
| `GET/POST /api/workflows/[workflowId]/executions` | workflow admin | List / start live execution |
| `GET /api/workflows/executions/[executionId]` | workflow admin | Execution with logs |
| `POST /api/workflows/executions/[executionId]/action` | workflow admin or pending owner | Approve/reject waiting step |
| `GET /api/workflows/summary` | workflow admin | Dashboard stats and recent executions |
| `GET /api/workflows/context` | module-visible users | Sanitized workflow + derived node states for diagrams |

## 6. Workflow Builder UI

`WorkflowBuilder` (`src/components/workflow-builder.tsx`) is mounted in DSA Super Admin → Workflow Builder inside `dsa-admin-panel.tsx`.

- Left panel: 20 node types grouped as Flow, People, Logic, Automation, Documents. Drag onto the canvas or click to add.
- Canvas: custom SVG/HTML canvas (no React Flow dependency) with pan, zoom, drag, connect handles, edge selection and delete. Clicking an edge then a target node creates a connection.
- Right inspector: per-type configuration (owner, department, role, approval stage, condition field/operator/value, wait amount/unit, recipients/subject/template, document type, API endpoint/method/retries/simulate failure, AI prompt/model, data fields, assignment target, escalation), node permissions, and connection list.
- Top actions: Save draft, Test run, Publish (with change note), Activate/Deactivate, Delete, Auto-arrange, zoom, SVG download.
- Bottom panels: validation issues, executions with node states/logs and approve/reject actions, version history with restore into the editor.
- Dashboard: DSA admin overview fetches `/api/workflows/summary` and renders `WorkflowOverview` (counts and recent executions).

## 7. Reusable contextual components

From `src/components/workflow-context.tsx`:

| Component | Use |
| --- | --- |
| `WorkflowProgressDiagram` | Read-only flow diagram with node states, legend and stage details; used on exit cases and can be used on request details |
| `WorkflowDependencyGraph` | Alias wrapper of the progress diagram for dependency views |
| `ApprovalTimeline` | Vertical approval/history list with status and note |
| `WorkflowExecutionViewer` | Execution header, node state chips and collapsible logs |
| `WorkflowOverview` | Summary cards and recent executions table for admin dashboards |
| `workflowModuleLabel` | Human label for module keys |

All contextual components accept `canViewTechnical`. Pass `false` for HR/department users so technical configuration stays hidden.

## 8. Notifications and email

- Workflow `notification` nodes produce log entries and node states; in-app and email delivery depend on SMTP configuration.
- Exit email templates and delivery log are managed in the Exit workspace; DSA requests have templates and delivery in the admin panel.
- Without SMTP variables, email steps log as skipped/simulated and no external mail is sent.

## 9. Adding a new module

1. Add the workflow seed (or create it in the builder) with a unique `module` key, department code and node `stageKey`s if status mapping is needed.
2. Extend `canViewWorkflowModule` in `src/lib/workflow-auth.ts` with the access rule.
3. Add a `deriveXProgress` mapper in `src/lib/workflow-api.ts` if the module has its own statuses.
4. Fetch `GET /api/workflows/context?module=<key>&status=<status>` from the module page and render `WorkflowProgressDiagram` with `canViewTechnical` from the response.
5. Never expose the full definition or admin actions to non-admin users.
