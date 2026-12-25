# Role and Permission Matrix

## 1. Roles

Seeded by `scripts/db-init.mjs`:

| Role key | Name | Scope | Permissions |
| --- | --- | --- | --- |
| `super_admin` | Super Admin | Platform | `platform.manage`, `departments.read/manage`, `users.manage`, `department.tasks.read/create/update`, `department.review`, `department.requests.manage/create`, `hr.tasks.read/create/update`, `hr.review`, `people.read`, `audit.read` |
| `director` | Director | Platform | Same as Super Admin |
| `department_head` | Department Head | One department | `department.tasks.read/create/update`, `department.review`, `department.requests.manage/create`, `department.users.manage`, `people.read` |
| `department_admin` | Department Administrator | One department | `department.tasks.read/create/update`, `department.review`, `department.requests.manage/create`, `people.read` |
| `employee` | Employee / Team Member | One department | `assigned.tasks.read`, `assigned.tasks.update` |
| `management_reviewer` | Management Reviewer | Platform/department | `department.tasks.read`, `department.review`, `audit.read` |

Platform roles have `department_id = null`. Department roles are bound to a department through `user_roles.department_id`. A user can hold roles in more than one department.

## 2. Feature access matrix

Legend: ✓ allowed, — blocked, ◐ allowed only with an explicit grant / ownership rule.

| Capability | Super Admin / Director | HRA Head / Admin | Other Dept Head / Admin | HR employee (HRA) | Other employee | Management Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| Sign in, own profile | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Own department workspace | ✓ | ✓ | ✓ | ✓ | ✓ | ◐ |
| Department requests (submit/respond) | ✓ | ✓ | ✓ | ✓ | ✓ | ◐ |
| Manage department tabs (`/api/workspace-navigation`) | ✓ | ✓ own dept | ✓ own dept | — | — | — |
| People & roles (`/api/platform/users`) | ✓ | ◐ via user management rule | — | — | — | — |
| Grant/revoke Exit Process access | ✓ | ✓ | — | — | — | — |
| Exit Process workspace | ✓ | ✓ | — | ◐ with exit access | ◐ with exit access | — |
| Exit Process workflow diagram (read) | ✓ full | ✓ sanitized | — | — | — | — |
| Department request flowchart | ✓ | ✓ | ✓ | ◐ | ◐ | ◐ |
| DSA Admin panel (platform tools) | ✓ | — | — | — | — | — |
| Workflow Builder (create/edit/publish/delete) | ✓ | — | — | — | — | — |
| Workflow test/live executions | ✓ | — | — | — | — | — |
| Workflow summary dashboard | ✓ | — | — | — | — | — |
| Approve/reject waiting execution | ✓ | ◐ only if pending owner matches user name | — | — | — | — |
| Quick user access (view as another user) | ✓ | — | — | — | — | — |
| Audit events read | ✓ | — | — | — | — | ◐ |

## 3. Workflow access rules (code)

From `src/lib/workflow-auth.ts`:

- `isWorkflowAdmin(session)`: true when permissions include `platform.manage` or role key is `super_admin` or `director`.
- `isExitWorkflowViewer(session)`: workflow admin, or HRA `department_head` / `department_admin`.
- `canViewWorkflowModule(session, module, departmentCode)`:
  - workflow admin: all modules;
  - `exit`: only `isExitWorkflowViewer`;
  - `department_request` / `dsa_request`: any signed-in user;
  - otherwise: department must match the session department (or the workflow has no department).
- `isExitPlatformAdmin(session)`: `platform.manage`, or HRA/DSA head/admin/super_admin/director.

## 4. Route protection summary

| Route group | Check |
| --- | --- |
| `/api/workflows` GET | session required; non-admin list filtered by active/published and `canViewWorkflowModule`, definition sanitized |
| `/api/workflows` POST, `/[id]` PUT/DELETE, publish, activate, versions, test, executions, summary | `isWorkflowAdmin` (403 otherwise) |
| `/api/workflows/context` | session required; `canViewWorkflowModule` for requested module (403 for exit to unauthorized users); sanitized for non-admin |
| `/api/workflows/executions/[id]/action` | workflow admin, or pending owner name matches signed-in user |
| `/api/platform/**` | `requireUserManagement` / `platform.manage`; exit access also allows HRA heads |
| `/api/auth/quick-access` | `platform.manage` only, blocked while already impersonating |
| `/api/exit/[...path]` | authenticated proxy with exit access check; signs short-lived actor assertion for FastAPI |
| `/api/department-requests` | signed-in user; target/source department rules |

## 5. Data visibility for diagrams

- `GET /api/workflows/context` and `GET /api/workflows` call `publicDefinition` for non-admins. This keeps node title, type, position, edges and only owner/department/role/stage/approvalStage/documentType/required/wait fields in `config`.
- Hidden from non-admins: `permissions`, `endpoint`, `method`, `integrationKey`, `prompt`, `model`, `simulateFailure`, `retries`, and all admin execution lists.
- `canViewTechnical` in the UI equals `isWorkflowAdmin(session)`.
- HRA exit viewers get the exit workflow when the case status mapping is applied, but cannot edit (`PUT` returns 403).

## 6. Authentication notes

- Department Authenticator enrollment is required for department-scoped roles; platform roles bypass it.
- `ALLOW_LOCAL_PASSWORD_RESET_LINK=true` enables dev-only reset links. Keep it false outside local development.
- `DEMO_USERS=true` seeds synthetic demo accounts; disable in production.
