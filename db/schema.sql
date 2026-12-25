create extension if not exists pgcrypto;

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  status text not null default 'active' check (status in ('active','suspended')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  code text not null,
  name text not null,
  business_area text not null default 'Corporate',
  module_status text not null default 'available_on_request' check (module_status in ('first_module','available_on_request','active','paused')),
  created_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (organization_id, name)
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  password_hash text not null,
  status text not null default 'active' check (status in ('active','invited','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_department_mfa (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  secret_ciphertext text not null,
  enabled_at timestamptz,
  last_used_step bigint not null default 0,
  failed_attempts smallint not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, department_id)
);

create table if not exists password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_reset_tokens_user_idx on password_reset_tokens(user_id, created_at desc);


create table if not exists roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete cascade,
  role_key text not null,
  name text not null,
  permissions text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique nulls not distinct (organization_id, role_key)
);

create table if not exists user_roles (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  role_id uuid not null references roles(id) on delete restrict,
  department_id uuid references departments(id) on delete set null,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references users(id) on delete set null,
  primary key (id)
);

create unique index if not exists user_roles_department_unique_idx
  on user_roles(user_id, organization_id, role_id, department_id) where department_id is not null;
create unique index if not exists user_roles_global_unique_idx
  on user_roles(user_id, organization_id, role_id) where department_id is null;

create table if not exists user_exit_process_access (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  granted_by uuid references users(id) on delete set null,
  membership_created_by_grant boolean not null default false,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

alter table user_roles add column if not exists id uuid default gen_random_uuid();
do $$
declare pk_name text;
begin
  select conname into pk_name from pg_constraint where conrelid='user_roles'::regclass and contype='p';
  if pk_name is not null and not exists (
    select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
    where c.conrelid='user_roles'::regclass and c.contype='p' and a.attname='id'
  ) then execute format('alter table user_roles drop constraint %I', pk_name); end if;
  if not exists (select 1 from pg_constraint where conrelid='user_roles'::regclass and contype='p') then
    alter table user_roles add primary key (id);
  end if;
end $$;

create table if not exists employee_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  department_id uuid references departments(id) on delete set null,
  employee_code text not null,
  job_title text not null,
  manager_profile_id uuid references employee_profiles(id) on delete set null,
  employment_status text not null default 'active' check (employment_status in ('active','on_leave','separated')),
  start_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code),
  unique (user_id)
);

create table if not exists work_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  department_id uuid not null references departments(id) on delete restrict,
  reference text not null,
  title text not null check (length(trim(title)) between 2 and 180),
  description text not null default '',
  category text not null default 'General',
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  status text not null default 'not_started' check (status in ('not_started','in_progress','pending_review','on_hold','completed','cancelled')),
  assignee_id uuid references employee_profiles(id) on delete set null,
  owner_user_id uuid references users(id) on delete set null,
  created_by uuid not null references users(id) on delete restrict,
  start_date date,
  due_date date,
  original_due_date date,
  revised_due_date date,
  progress smallint not null default 0 check (progress between 0 and 100),
  pending_reason text not null default '',
  next_action text not null default '',
  review_required boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, reference)
);

create index if not exists work_items_org_dept_status_idx on work_items(organization_id, department_id, status);
create index if not exists work_items_owner_due_idx on work_items(owner_user_id, due_date) where status <> 'completed';

create table if not exists department_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  reference text not null,
  source_department_id uuid not null references departments(id) on delete restrict,
  target_department_id uuid not null references departments(id) on delete restrict,
  requested_by uuid not null references users(id) on delete restrict,
  title text not null check (length(trim(title)) between 3 and 180),
  request_type text not null default 'Digital change',
  description text not null default '',
  expected_outcome text not null default '',
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  status text not null default 'submitted' check (status in ('submitted','accepted','in_progress','needs_information','completed','rejected','cancelled')),
  response_note text not null default '',
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, reference),
  check (source_department_id <> target_department_id)
);
create index if not exists department_requests_org_created_idx on department_requests(organization_id, created_at desc);
create index if not exists department_requests_target_status_idx on department_requests(target_department_id, status, created_at desc);

create table if not exists department_request_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references department_requests(id) on delete cascade,
  uploaded_by uuid not null references users(id) on delete restrict,
  original_name text not null,
  storage_key text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now()
);

create table if not exists department_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references department_requests(id) on delete cascade,
  actor_id uuid references users(id) on delete set null,
  event_type text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists work_item_decisions (
  id uuid primary key default gen_random_uuid(),
  work_item_id uuid not null references work_items(id) on delete cascade,
  decision text not null check (decision in ('approved','rejected','need_more_information','on_hold')),
  remarks text not null default '',
  decided_by uuid not null references users(id) on delete restrict,
  decided_at timestamptz not null default now()
);

create table if not exists work_item_comments (
  id uuid primary key default gen_random_uuid(),
  work_item_id uuid not null references work_items(id) on delete cascade,
  author_id uuid not null references users(id) on delete restrict,
  body text not null check (length(trim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);

create table if not exists audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references organizations(id) on delete cascade,
  actor_id uuid references users(id) on delete set null,
  department_id uuid references departments(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_events_org_created_idx on audit_events(organization_id, created_at desc);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  recipient_id uuid not null references users(id) on delete cascade,
  event_type text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sent','failed','read')),
  available_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function reject_audit_event_change() returns trigger language plpgsql as $$
begin
  raise exception 'Audit events are append-only';
end;
$$;
drop trigger if exists audit_events_immutable on audit_events;
create trigger audit_events_immutable before update or delete on audit_events for each row execute function reject_audit_event_change();

-- Automation request options + Gemini workflow diagram (added for DSA request workflow)
alter table department_requests add column if not exists automation_options jsonb not null default '{}'::jsonb;
alter table department_requests add column if not exists diagram jsonb;
alter table department_requests add column if not exists diagram_source text not null default '';
alter table department_requests add column if not exists diagram_generated_at timestamptz;

-- Per-department workspace navigation (tabs, order, visibility) controlled by department admin / DSA
create table if not exists department_navigation (
  organization_id uuid not null references organizations(id) on delete cascade,
  department_code text not null,
  tabs jsonb not null default '[]'::json,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, department_code)
);

-- Central workflow definitions, versioning, execution engine and logs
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
create index if not exists workflow_definitions_org_idx on workflow_definitions(organization_id, module, department_code);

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
create index if not exists workflow_executions_workflow_idx on workflow_executions(workflow_id, started_at desc);

create table if not exists workflow_execution_logs (
  id bigserial primary key,
  execution_id uuid not null references workflow_executions(id) on delete cascade,
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  node_id text not null default '',
  level text not null default 'info' check (level in ('info','success','warning','error')),
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists workflow_execution_logs_execution_idx on workflow_execution_logs(execution_id, created_at);
