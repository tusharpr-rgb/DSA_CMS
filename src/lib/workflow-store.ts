import { database } from "./db";
import { runWorkflow, type EngineLog } from "./workflow-engine";
import {
  normalizeDefinition, validateWorkflow, autoLayout,
  type WorkflowDefinition, type WorkflowExecution, type WorkflowExecutionLog,
  type WorkflowNode, type WorkflowNodeConfig, type WorkflowNodeType, type WorkflowRecord, type WorkflowVersion,
} from "./workflow-types";

type Row = Record<string, any>;

const SCHEMA_SQL = `
create table if not exists workflow_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null, description text not null default '', module text not null default 'general',
  department_code text not null default '', status text not null default 'draft',
  is_active boolean not null default false,
  definition jsonb not null default '{"nodes":[],"edges":[]}'::jsonb,
  active_version_id uuid, published_at timestamptz, published_by uuid references users(id) on delete set null,
  published_by_name text not null default '', created_by uuid references users(id) on delete set null,
  updated_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists workflow_versions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  version integer not null, definition jsonb not null, change_note text not null default '',
  published_by uuid references users(id) on delete set null, published_by_name text not null default '',
  created_at timestamptz not null default now(), unique (workflow_id, version)
);
create table if not exists workflow_executions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  version_id uuid references workflow_versions(id) on delete set null,
  version_number integer, workflow_name text not null default '', module text not null default 'general',
  department_code text not null default '', mode text not null default 'test', status text not null default 'running',
  triggered_by uuid references users(id) on delete set null, triggered_by_name text not null default '',
  context jsonb not null default '{}'::jsonb, node_states jsonb not null default '{}'::jsonb,
  pending_node_id text not null default '', pending_node_label text not null default '',
  pending_owner text not null default '', error text not null default '',
  started_at timestamptz not null default now(), finished_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists workflow_execution_logs (
  id bigserial primary key,
  execution_id uuid not null references workflow_executions(id) on delete cascade,
  workflow_id uuid not null references workflow_definitions(id) on delete cascade,
  node_id text not null default '', level text not null default 'info', message text not null,
  created_at timestamptz not null default now()
);
`;

declare global {
  // eslint-disable-next-line no-var
  var msiWorkflowSchema: Promise<void> | undefined;
}

export async function ensureWorkflowSchema() {
  if (!global.msiWorkflowSchema) {
    global.msiWorkflowSchema = (async () => {
      const client = database();
      for (const statement of SCHEMA_SQL.split(";").map((item) => item.trim()).filter(Boolean)) {
        await client.query(statement);
      }
    })().catch((error) => { global.msiWorkflowSchema = undefined; throw error; });
  }
  await global.msiWorkflowSchema;
}

function n(id: string, type: WorkflowNodeType, title: string, description: string, x: number, y: number, config: WorkflowNodeConfig = {}): WorkflowNode {
  return { id, type, title, description, x, y, config };
}

function exitWorkflowDefinition(): WorkflowDefinition {
  const nodes: WorkflowNode[] = [
    n("start", "start", "Employee submits exit request", "Invitation or HR-created exit request enters the clearance process.", 40, 250),
    n("hr_verification", "user_action", "HR verification", "Verify employee details and resignation information.", 320, 250, { owner: "HR Admin", department: "HR & Administration", role: "hr_admin", stageKey: "hrver", permissions: { roles: "hr_admin,department_head", departments: "HRA" } }),
    n("manager_clearance", "approval", "Reporting manager clearance", "Confirm handover and pending duties.", 600, 250, { owner: "Reporting manager", role: "department_head", stageKey: "mgr", approvalStage: "Manager clearance" }),
    n("parallel_departments", "parallel", "Start departmental clearances", "IT, Store and Finance clearances run at the same time.", 880, 250),
    n("it_clearance", "document_verification", "IT clearance", "Revoke access and confirm asset return.", 1160, 60, { owner: "IT Admin", department: "Digital Systems & Automation", stageKey: "it", documentType: "IT clearance record", permissions: { departments: "DSA" } }),
    n("store_clearance", "document_verification", "Store / asset clearance", "Confirm returned assets and acknowledgement.", 1160, 250, { owner: "Store Admin", stageKey: "store", documentType: "Asset clearance record" }),
    n("finance_clearance", "document_verification", "Finance clearance", "Close advances, loans and claims.", 1160, 440, { owner: "Finance Admin", department: "Finance", stageKey: "fin", documentType: "Finance clearance record", permissions: { departments: "FIN" } }),
    n("departmental_merge", "merge", "Join departmental clearances", "All required departments must clear.", 1440, 250),
    n("hr_clearance", "approval", "HR & Admin clearance", "Issue letters and collect acknowledgements.", 1720, 250, { owner: "HR Admin", department: "HR & Administration", role: "hr_admin", stageKey: "hr", approvalStage: "HR & Admin clearance" }),
    n("final_approval", "approval", "Final approval", "Approve and close the exit case.", 2000, 250, { owner: "Approver", role: "approver", stageKey: "ap", approvalStage: "Final approval" }),
    n("notify", "email", "Notify employee and archive", "Send final confirmation email and archive the record.", 2280, 250, { recipients: "employee,HR Admin", subject: "Exit clearance completed", template: "case_completed" }),
    n("end", "end", "Exit process complete", "Case closed and signed record archived.", 2560, 250),
  ];
  return {
    nodes,
    edges: [
      { id: "e1", source: "start", target: "hr_verification", label: "Submitted" },
      { id: "e2", source: "hr_verification", target: "manager_clearance", label: "Verified" },
      { id: "e3", source: "manager_clearance", target: "parallel_departments", label: "Approved" },
      { id: "e4", source: "parallel_departments", target: "it_clearance", label: "IT" },
      { id: "e5", source: "parallel_departments", target: "store_clearance", label: "Store" },
      { id: "e6", source: "parallel_departments", target: "finance_clearance", label: "Finance" },
      { id: "e7", source: "it_clearance", target: "departmental_merge", label: "Cleared" },
      { id: "e8", source: "store_clearance", target: "departmental_merge", label: "Cleared" },
      { id: "e9", source: "finance_clearance", target: "departmental_merge", label: "Cleared" },
      { id: "e10", source: "departmental_merge", target: "hr_clearance", label: "All cleared" },
      { id: "e11", source: "hr_clearance", target: "final_approval", label: "Approved" },
      { id: "e12", source: "final_approval", target: "notify", label: "Approved" },
      { id: "e13", source: "notify", target: "end", label: "Sent" },
    ],
  };
}

function dsaRequestWorkflowDefinition(): WorkflowDefinition {
  const nodes: WorkflowNode[] = [
    n("start", "start", "Department request received", "A department sends an automation request to DSA.", 40, 220),
    n("triage", "approval", "DSA intake review", "Review scope, priority and fit. No auto-assignment.", 300, 220, { owner: "DSA Super Admin", department: "Digital Systems & Automation", approvalStage: "Intake review" }),
    n("requirements", "user_action", "Requirements analysis", "Confirm process steps, data access and department approval.", 560, 220, { owner: "DSA analyst", department: "Digital Systems & Automation" }),
    n("parallel_build", "parallel", "Prepare approval and build", "Department approval and workflow build run together.", 820, 220),
    n("dept_approval", "approval", "Department head approval", "Confirm scope and process ownership.", 1080, 100, { owner: "Department head", approvalStage: "Department approval" }),
    n("build", "user_action", "Configure workflow", "Build the workflow for the requesting department.", 1080, 340, { owner: "DSA delivery team", department: "Digital Systems & Automation" }),
    n("merge", "merge", "Join build and approval", "Approval and build both complete.", 1340, 220),
    n("testing", "user_action", "Test with users", "Validate the result with the requesting department.", 1600, 220, { owner: "Department users" }),
    n("notify", "email", "Notify requester", "Send the result and release decision.", 1860, 220, { recipients: "department requester", subject: "Automation request update" }),
    n("end", "end", "Request delivered", "Workflow released and monitoring starts.", 2120, 220),
  ];
  return {
    nodes,
    edges: [
      { id: "e1", source: "start", target: "triage", label: "Submitted" },
      { id: "e2", source: "triage", target: "requirements", label: "Accepted" },
      { id: "e3", source: "requirements", target: "parallel_build", label: "Ready" },
      { id: "e4", source: "parallel_build", target: "dept_approval", label: "Approval" },
      { id: "e5", source: "parallel_build", target: "build", label: "Build" },
      { id: "e6", source: "dept_approval", target: "merge", label: "Approved" },
      { id: "e7", source: "build", target: "merge", label: "Built" },
      { id: "e8", source: "merge", target: "testing", label: "Ready to test" },
      { id: "e9", source: "testing", target: "notify", label: "Tested" },
      { id: "e10", source: "notify", target: "end", label: "Sent" },
    ],
  };
}

function hrTaskWorkflowDefinition(): WorkflowDefinition {
  const nodes: WorkflowNode[] = [
    n("start", "start", "HR task submitted", "A new HR work item enters the queue.", 40, 200),
    n("assign", "assignment", "Assign an owner", "Route to the correct HR specialist.", 320, 200, { owner: "HR Head", targetUser: "HR specialist", role: "hr_admin" }),
    n("review", "approval", "Review outcome", "Check evidence and completion notes.", 600, 200, { owner: "Department Head", approvalStage: "Task review" }),
    n("notify", "notification", "Notify requester", "Send the result and close the item.", 880, 200, { recipients: "requester", subject: "HR task completed" }),
    n("end", "end", "Task closed", "HR task record closed.", 1160, 200),
  ];
  return {
    nodes,
    edges: [
      { id: "e1", source: "start", target: "assign", label: "New" },
      { id: "e2", source: "assign", target: "review", label: "Assigned" },
      { id: "e3", source: "review", target: "notify", label: "Approved" },
      { id: "e4", source: "notify", target: "end", label: "Sent" },
    ],
  };
}

export async function ensureDefaultWorkflows(organizationId: string, userId?: string) {
  await ensureWorkflowSchema();
  const { rows } = await database().query("select count(*)::int as count from workflow_definitions where organization_id=$1", [organizationId]);
  if ((rows[0]?.count || 0) > 0) return;
  const defaults: { name: string; description: string; module: string; department_code: string; definition: WorkflowDefinition }[] = [
    { name: "Employee Exit Clearance", description: "Official MSI employee exit clearance workflow: HR verification, manager clearance, IT/Store/Finance, HR & Admin, final approval.", module: "exit", department_code: "HRA", definition: exitWorkflowDefinition() },
    { name: "Department Automation Request", description: "DSA intake, requirements analysis, approval and delivery of a department automation request.", module: "department_request", department_code: "DSA", definition: dsaRequestWorkflowDefinition() },
    { name: "HR Task Review", description: "HR work item assignment, review and requester notification.", module: "hr_task", department_code: "HRA", definition: hrTaskWorkflowDefinition() },
  ];
  for (const item of defaults) {
    const createdId = await createWorkflow(organizationId, item, userId);
    await publishWorkflow(organizationId, createdId, userId, "Initial default workflow");
    await setWorkflowActive(organizationId, createdId, true);
  }
}

export function mapWorkflow(row: Row): WorkflowRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    module: row.module || "general",
    department_code: row.department_code || "",
    status: row.status || "draft",
    is_active: Boolean(row.is_active),
    definition: normalizeDefinition(row.definition),
    active_version_id: row.active_version_id || null,
    active_version: row.active_version ?? null,
    published_at: row.published_at || null,
    published_by_name: row.published_by_name || "",
    updated_at: row.updated_at || null,
    created_at: row.created_at || null,
    execution_count: row.execution_count ?? undefined,
    failed_count: row.failed_count ?? undefined,
    waiting_count: row.waiting_count ?? undefined,
  };
}

export async function listWorkflows(organizationId: string, filters: { module?: string; departmentCode?: string } = {}) {
  await ensureDefaultWorkflows(organizationId);
  const params: unknown[] = [organizationId];
  let where = "w.organization_id=$1";
  if (filters.module) { params.push(filters.module); where += ` and w.module=$${params.length}`; }
  if (filters.departmentCode) { params.push(filters.departmentCode); where += ` and w.department_code=$${params.length}`; }
  const { rows } = await database().query(
    `select w.*, v.version as active_version,
            (select count(*)::int from workflow_executions e where e.workflow_id=w.id and e.mode='live' and e.status in ('waiting','running')) as waiting_count,
            (select count(*)::int from workflow_executions e where e.workflow_id=w.id and e.status='failed') as failed_count,
            (select count(*)::int from workflow_executions e where e.workflow_id=w.id) as execution_count
     from workflow_definitions w left join workflow_versions v on v.id=w.active_version_id
     where ${where} order by case w.module when 'exit' then 0 else 1 end, w.updated_at desc`,
    params,
  );
  return rows.map(mapWorkflow);
}

export async function getWorkflow(organizationId: string, workflowId: string) {
  await ensureDefaultWorkflows(organizationId);
  const { rows: [row] } = await database().query(
    `select w.*, v.version as active_version,
            (select count(*)::int from workflow_executions e where e.workflow_id=w.id and e.status='failed') as failed_count,
            (select count(*)::int from workflow_executions e where e.workflow_id=w.id) as execution_count
     from workflow_definitions w left join workflow_versions v on v.id=w.active_version_id
     where w.organization_id=$1 and w.id=$2`,
    [organizationId, workflowId],
  );
  return row ? mapWorkflow(row) : null;
}

export async function createWorkflow(organizationId: string, input: { name: string; description?: string; module?: string; department_code?: string; definition?: WorkflowDefinition }, userId?: string) {
  const definition = input.definition ? normalizeDefinition(input.definition) : normalizeDefinition({
    nodes: [
      { id: "start", type: "start", title: "Start", description: "Trigger", x: 60, y: 220, config: {} },
      { id: "end", type: "end", title: "End", description: "Complete", x: 400, y: 220, config: {} },
    ],
    edges: [{ id: "e1", source: "start", target: "end", label: "Next" }],
  });
  const { rows: [row] } = await database().query(
    `insert into workflow_definitions(organization_id,name,description,module,department_code,definition,created_by,updated_by)
     values($1,$2,$3,$4,$5,$6::jsonb,$7,$7) returning id`,
    [organizationId, input.name.slice(0, 160), (input.description || "").slice(0, 1000), (input.module || "general").slice(0, 60), (input.department_code || "").slice(0, 20), JSON.stringify(definition), userId || null],
  );
  return row.id as string;
}

export async function updateWorkflow(organizationId: string, workflowId: string, patch: { name?: string; description?: string; module?: string; department_code?: string; definition?: unknown }, userId?: string) {
  const existing = await getWorkflow(organizationId, workflowId);
  if (!existing) return null;
  const definition = patch.definition ? normalizeDefinition(patch.definition) : existing.definition;
  const { rows: [row] } = await database().query(
    `update workflow_definitions set name=$1, description=$2, module=$3, department_code=$4, definition=$5::jsonb, updated_by=$6, updated_at=now()
     where organization_id=$7 and id=$8 returning id`,
    [(patch.name ?? existing.name).slice(0, 160), (patch.description ?? existing.description).slice(0, 1000), (patch.module ?? existing.module).slice(0, 60), (patch.department_code ?? existing.department_code).slice(0, 20), JSON.stringify(definition), userId || null, organizationId, workflowId],
  );
  return row ? getWorkflow(organizationId, workflowId) : null;
}

export async function deleteWorkflow(organizationId: string, workflowId: string) {
  const { rowCount } = await database().query("delete from workflow_definitions where organization_id=$1 and id=$2", [organizationId, workflowId]);
  return (rowCount || 0) > 0;
}

export async function publishWorkflow(organizationId: string, workflowId: string, userId: string | undefined, userName: string, changeNote = "") {
  const workflow = await getWorkflow(organizationId, workflowId);
  if (!workflow) return { error: "Workflow not found.", status: 404 as const };
  const issues = validateWorkflow(workflow.definition);
  const errors = issues.filter((issue) => issue.level === "error");
  if (errors.length) return { error: errors[0].message, issues, status: 422 as const };
  const { rows: [latest] } = await database().query("select coalesce(max(version),0)::int as version from workflow_versions where workflow_id=$1", [workflowId]);
  const version = (latest?.version || 0) + 1;
  const { rows: [saved] } = await database().query(
    `insert into workflow_versions(workflow_id,organization_id,version,definition,change_note,published_by,published_by_name)
     values($1,$2,$3,$4::jsonb,$5,$6,$7) returning id,version,created_at`,
    [workflowId, organizationId, version, JSON.stringify(workflow.definition), (changeNote || `Published version ${version}`).slice(0, 400), userId || null, userName || "DSA Super Admin"],
  );
  await database().query(
    `update workflow_definitions set status='published', active_version_id=$1, published_at=now(), published_by=$2, published_by_name=$3,
       is_active = case when published_at is null then true else is_active end, updated_at=now()
     where organization_id=$4 and id=$5`,
    [saved.id, userId || null, userName || "DSA Super Admin", organizationId, workflowId],
  );
  await audit(organizationId, userId, "workflow.published", workflowId, { name: workflow.name, version, issues: issues.length, changeNote });
  return { version: saved.version, versionId: saved.id, created_at: saved.created_at, issues };
}

export async function setWorkflowActive(organizationId: string, workflowId: string, active: boolean, userId?: string, userName?: string) {
  const workflow = await getWorkflow(organizationId, workflowId);
  if (!workflow) return { error: "Workflow not found.", status: 404 as const };
  if (active && workflow.status !== "published") return { error: "Publish the workflow before activating it.", status: 409 as const };
  await database().query("update workflow_definitions set is_active=$1, updated_by=$2, updated_at=now() where organization_id=$3 and id=$4", [active, userId || null, organizationId, workflowId]);
  await audit(organizationId, userId, active ? "workflow.activated" : "workflow.deactivated", workflowId, { name: workflow.name });
  return { is_active: active };
}

export async function listVersions(organizationId: string, workflowId: string): Promise<WorkflowVersion[]> {
  const { rows } = await database().query(
    "select id,workflow_id,version,definition,change_note,published_by_name,created_at from workflow_versions where organization_id=$1 and workflow_id=$2 order by version desc",
    [organizationId, workflowId],
  );
  return rows.map((row: Row) => ({ ...row, definition: normalizeDefinition(row.definition) }));
}

function mapExecution(row: Row, logs?: WorkflowExecutionLog[]): WorkflowExecution {
  return {
    id: row.id,
    workflow_id: row.workflow_id,
    version_id: row.version_id,
    version_number: row.version_number,
    workflow_name: row.workflow_name,
    module: row.module,
    department_code: row.department_code,
    mode: row.mode,
    status: row.status,
    triggered_by_name: row.triggered_by_name || "",
    context: row.context || {},
    node_states: row.node_states || {},
    pending_node_id: row.pending_node_id || "",
    pending_node_label: row.pending_node_label || "",
    pending_owner: row.pending_owner || "",
    error: row.error || "",
    started_at: row.started_at,
    finished_at: row.finished_at,
    logs,
  };
}

async function writeLogs(executionId: string, workflowId: string, logs: EngineLog[]) {
  for (const entry of logs) {
    await database().query(
      "insert into workflow_execution_logs(execution_id,workflow_id,node_id,level,message) values($1,$2,$3,$4,$5)",
      [executionId, workflowId, entry.nodeId || "", entry.level, entry.message.slice(0, 1000)],
    );
  }
}

export async function startExecution(params: {
  organizationId: string; workflow: WorkflowRecord; userId?: string; userName: string;
  mode: "test" | "live"; context?: Record<string, unknown>; autoApprove?: boolean;
  definitionOverride?: WorkflowDefinition; versionId?: string | null; versionNumber?: number | null;
}) {
  const definition = params.definitionOverride || params.workflow.definition;
  const context = params.context || {};
  const result = runWorkflow(definition, context, { mode: params.mode, autoApprove: params.autoApprove });
  const { rows: [execution] } = await database().query(
    `insert into workflow_executions(organization_id,workflow_id,version_id,version_number,workflow_name,module,department_code,mode,status,triggered_by,triggered_by_name,context,node_states,pending_node_id,pending_node_label,pending_owner,error,finished_at)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15,$16,$17,case when $9 in ('completed','failed') then now() else null end) returning id`,
    [params.organizationId, params.workflow.id, params.versionId || params.workflow.active_version_id || null, params.versionNumber ?? params.workflow.active_version ?? null, params.workflow.name, params.workflow.module, params.workflow.department_code, params.mode, result.status === "waiting" ? "waiting" : result.status, params.userId || null, params.userName, JSON.stringify(context), JSON.stringify(result.nodeStates), result.pendingNodeId, result.pendingNodeLabel, result.pendingOwner, result.error],
  );
  await writeLogs(execution.id, params.workflow.id, result.logs);
  return getExecution(params.organizationId, execution.id, params.workflow.id);
}

export async function getExecution(organizationId: string, executionId: string, workflowId?: string): Promise<WorkflowExecution | null> {
  const params: unknown[] = [organizationId, executionId];
  let sql = "select * from workflow_executions where organization_id=$1 and id=$2";
  if (workflowId) { params.push(workflowId); sql += " and workflow_id=$3"; }
  const { rows: [row] } = await database().query(sql, params);
  if (!row) return null;
  const { rows: logs } = await database().query(
    "select id,node_id,level,message,created_at from workflow_execution_logs where execution_id=$1 order by created_at asc, id asc",
    [executionId],
  );
  return mapExecution(row, logs);
}

export async function listExecutions(organizationId: string, workflowId: string, limit = 30): Promise<WorkflowExecution[]> {
  const { rows } = await database().query(
    "select * from workflow_executions where organization_id=$1 and workflow_id=$2 order by started_at desc limit $3",
    [organizationId, workflowId, Math.min(100, limit)],
  );
  const executions: WorkflowExecution[] = [];
  for (const row of rows) {
    const { rows: logs } = await database().query(
      "select id,node_id,level,message,created_at from workflow_execution_logs where execution_id=$1 order by created_at asc, id asc",
      [row.id],
    );
    executions.push(mapExecution(row, logs));
  }
  return executions;
}

export async function historyWorkflow(organizationId: string, workflowId: string, limit = 20) {
  return listExecutions(organizationId, workflowId, limit);
}

export async function actOnExecution(params: {
  organizationId: string; executionId: string; action: "approve" | "reject"; note?: string;
  userId?: string; userName: string; authorized: boolean;
}) {
  const execution = await getExecution(params.organizationId, params.executionId);
  if (!execution) return { error: "Execution not found.", status: 404 as const };
  if (execution.status !== "waiting" || !execution.pending_node_id) return { error: "This execution is not waiting for an action.", status: 409 as const };
  if (!params.authorized && !isSameActor(execution.pending_owner, params.userName)) return { error: "You are not allowed to act on this approval stage.", status: 403 as const };
  const { rows: [workflowRow] } = await database().query("select * from workflow_definitions where organization_id=$1 and id=$2", [params.organizationId, execution.workflow_id]);
  if (!workflowRow) return { error: "Workflow definition not found.", status: 404 as const };
  // Use the version snapshot that the execution started with.
  let definition = normalizeDefinition(workflowRow.definition);
  if (execution.version_id) {
    const { rows: [version] } = await database().query("select definition from workflow_versions where id=$1", [execution.version_id]);
    if (version?.definition) definition = normalizeDefinition(version.definition);
  }
  const decision = params.action === "approve" ? "approved" : "rejected";
  const result = runWorkflow(definition, execution.context, {
    mode: execution.mode, resumeFrom: execution.pending_node_id, decision,
    initialStates: execution.node_states,
  });
  const mergedLogs: EngineLog[] = [...result.logs];
  if (params.note) mergedLogs.unshift({ nodeId: execution.pending_node_id, level: "info", message: `Note from ${params.userName}: ${params.note.slice(0, 500)}` });
  await database().query(
    `update workflow_executions set status=$1, node_states=$2::jsonb, pending_node_id=$3, pending_node_label=$4, pending_owner=$5, error=$6,
       finished_at=case when $1 in ('completed','failed') then now() else finished_at end
     where organization_id=$7 and id=$8`,
    [result.status === "waiting" ? "waiting" : result.status, JSON.stringify(result.nodeStates), result.pendingNodeId, result.pendingNodeLabel, result.pendingOwner, result.error, params.organizationId, params.executionId],
  );
  await writeLogs(params.executionId, execution.workflow_id, mergedLogs);
  await audit(params.organizationId, params.userId, `workflow.execution.${params.action}`, execution.workflow_id, { executionId: params.executionId, nodeId: execution.pending_node_id, decision });
  return { execution: await getExecution(params.organizationId, params.executionId) };
}

function isSameActor(pendingOwner: string, userName: string) {
  if (!pendingOwner) return true;
  return pendingOwner.trim().toLowerCase() === userName.trim().toLowerCase();
}

export async function workflowSummary(organizationId: string) {
  await ensureDefaultWorkflows(organizationId);
  const { rows: [counts] } = await database().query(
    `select
       (select count(*)::int from workflow_definitions where organization_id=$1) as total,
       (select count(*)::int from workflow_definitions where organization_id=$1 and status='published') as published,
       (select count(*)::int from workflow_definitions where organization_id=$1 and is_active=true) as active,
       (select count(*)::int from workflow_executions where organization_id=$1 and status='waiting') as pending_approvals,
       (select count(*)::int from workflow_executions where organization_id=$1 and status='failed') as failed,
       (select count(*)::int from workflow_executions where organization_id=$1 and status='completed') as completed,
       (select count(*)::int from workflow_executions where organization_id=$1 and status='running') as running`,
    [organizationId],
  );
  const { rows: recent } = await database().query(
    `select id,workflow_id,workflow_name,module,mode,status,pending_node_label,pending_owner,error,triggered_by_name,started_at,finished_at
     from workflow_executions where organization_id=$1 order by started_at desc limit 10`,
    [organizationId],
  );
  return { ...counts, recent };
}

export async function audit(organizationId: string, userId: string | undefined, action: string, entityId: string, details: Record<string, unknown>) {
  try {
    await database().query(
      "insert into audit_events(organization_id,actor_id,action,entity_type,entity_id,details) values($1,$2,$3,'workflow_definition',$4,$5::jsonb)",
      [organizationId, userId || null, action, entityId, JSON.stringify(details)],
    );
  } catch { /* audit failures must not block a workflow action */ }
}

export type { WorkflowDefinition };
