# Database Migration Guide

## 1. How schema changes are applied

- `db/schema.sql` is the only schema source. All statements are idempotent (`create table if not exists`, `add column if not exists`, `create index if not exists`).
- `npm run db:init` (`scripts/db-init.mjs`) reads `DATABASE_URL` from `.env.local` (or the environment), executes `db/schema.sql`, then upserts the organization, 10 departments, 6 roles, the initial Super Admin and optional demo users in one transaction.
- The workflow store also runs `ensureWorkflowSchema()` on first use (the same `create table if not exists` statements) so a running app can create workflow tables if they are missing. Prefer `npm run db:init` for a clean migration.
- No destructive statements are used. Existing data is not dropped.

## 2. Tables added or extended

### Earlier modules (already present)

- `organizations`, `departments`, `users`, `user_department_mfa`, `password_reset_tokens`
- `roles`, `user_roles`, `user_exit_process_access`
- `employee_profiles`, `work_items`, `work_item_decisions`, `work_item_comments`
- `department_requests` (+ `automation_options`, `diagram`, `diagram_source`, `diagram_generated_at`), `department_request_documents`, `department_request_events`
- `audit_events` (append-only trigger), `notifications`
- `department_navigation` (per-department tab layout)

### Central workflow tables (new)

```sql
create table if not exists workflow_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  description text not null default '',
  module text not null default 'general',
  department_code text not null default '',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  is_active boolean not null default false,
  definition jsonb not null default '{"nodes":[],"edges":[]}'::jsonb,
  active_version_id uuid,
  published_at timestamptz,
  published_by uuid references users(id) on delete set null,
  published_by_name text not null default '',
  created_by uuid references users(id) on delete set null,
  updated_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workflow_definitions_org_idx
  on workflow_definitions(organization_id, module, department_code);

create table if not exists workflow_versions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  version integer not null,
  definition jsonb not null,
  change_note text not null default '',
  published_by uuid references users(id) on delete set null,
  published_by_name text not null default '',
  created_at timestamptz not null default now(),
  unique (workflow_id, version)
);

create table if not exists workflow_executions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  version_id uuid references workflow_versions(id) on delete set null,
  version_number integer,
  workflow_name text not null default '',
  module text not null default 'general',
  department_code text not null default '',
  mode text not null default 'test' check (mode in ('test','live')),
  status text not null default 'running' check (status in ('running','waiting','completed','failed','cancelled')),
  triggered_by uuid references users(id) on delete set null,
  triggered_by_name text not null default '',
  context jsonb not null default '{}'::jsonb,
  node_states jsonb not null default '{}'::jsonb,
  pending_node_id text not null default '',
  pending_node_label text not null default '',
  pending_owner text not null default '',
  error text not null default '',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists workflow_executions_workflow_idx
  on workflow_executions(workflow_id, started_at desc);

create table if not exists workflow_execution_logs (
  id bigserial primary key,
  execution_id uuid not null references workflow_executions(id) on delete cascade,
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  node_id text not null default '',
  level text not null default 'info' check (level in ('info','success','warning','error')),
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists workflow_execution_logs_execution_idx
  on workflow_execution_logs(execution_id, created_at);
```

Notes:

- `workflow_definitions.active_version_id` is a soft pointer (no FK constraint) so publishing/restoring cannot create a circular constraint. The application sets it together with `active_version`.
- `workflow_executions.version_id` can become null if a version is removed; the pinned `version_number` remains for display.
- Deleting a workflow row cascades to its versions, executions and logs.

## 3. Default workflow seed

On the first `listWorkflows`, `getWorkflow`, `workflowSummary` or `ensureDefaultWorkflows` call per organization, the app seeds three definitions, publishes them as version 1 and marks them active:

| Name | module | department_code |
| --- | --- | --- |
| Employee Exit Clearance | `exit` | `HRA` |
| Department Automation Request | `department_request` | `DSA` |
| HR Task Review | `hr_task` | `HRA` |

The seed runs only when the organization has no workflow rows. Re-running `db:init` does not add duplicates.

## 4. Migration steps for an existing database

1. Back up first: `docker exec dsa-msi-cms-postgres-1 pg_dump -U msi msi_cmas > backup.sql` (adjust container/user/db names).
2. Ensure `.env.local` has `DATABASE_URL`, `SESSION_SECRET`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`.
3. Run `npm run db:init`. It is safe to re-run and does not drop tables.
4. Start the app (`npm run dev` or Docker Compose). The first workflow API call seeds default workflows.
5. Verify: sign in as Super Admin, open DSA Admin → Workflow Builder, confirm 3 workflows appear.

## 5. Rollback

- App code rollback: revert the commit containing workflow tables/routes. Old code ignores the new tables.
- Optional schema rollback (destructive, only if no workflow data is needed):
  `drop table if exists workflow_execution_logs, workflow_executions, workflow_versions, workflow_definitions;`
- Never delete from `audit_events`; the trigger blocks updates and deletes by design.

## 6. Current local database state

`db:init` was applied successfully after adding the workflow tables. During API testing, an extra published version and test/live executions were created for the Exit workflow. They are sample execution records in `workflow_executions`, `workflow_execution_logs` and `workflow_versions`; remove them with SQL if a clean start is needed:

```sql
delete from workflow_executions where triggered_by_name = 'MSI Platform Administrator';
delete from workflow_versions where change_note = 'Test publish';
-- restore active_version_id to version 1 if needed
```

The cleanup was attempted but not completed because Docker Desktop was not running at the end of the session.
