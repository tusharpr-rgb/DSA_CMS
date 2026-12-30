export type WorkflowNodeType =
  | "start" | "end" | "user_action" | "department" | "approval" | "rejection"
  | "condition" | "branch" | "parallel" | "wait_delay" | "notification" | "email"
  | "document_upload" | "document_verification" | "api_integration" | "ai_action"
  | "data_update" | "assignment" | "escalation" | "merge";

export type WorkflowNodeConfig = {
  owner?: string;
  department?: string;
  role?: string;
  assignees?: string;
  stageKey?: string;
  approvalStage?: string;
  decision?: string;
  field?: string;
  operator?: "equals" | "not_equals" | "contains" | "greater_than" | "less_than" | "exists";
  value?: string;
  waitAmount?: number;
  waitUnit?: "minutes" | "hours" | "days";
  recipients?: string;
  subject?: string;
  template?: string;
  documentType?: string;
  required?: boolean;
  integrationKey?: string;
  endpoint?: string;
  method?: "GET" | "POST" | "PUT" | "PATCH";
  prompt?: string;
  model?: string;
  fields?: string;
  targetUser?: string;
  escalateAfterHours?: number;
  escalateTo?: string;
  retries?: number;
  timeoutHours?: number;
  simulateFailure?: boolean;
  permissions?: { roles?: string; departments?: string };
};

export type WorkflowNode = {
  id: string;
  type: WorkflowNodeType;
  title: string;
  description: string;
  x: number;
  y: number;
  config: WorkflowNodeConfig;
};

export type WorkflowEdge = {
  id: string;
  source: string;
  target: string;
  label: string;
  condition?: string;
};

export type WorkflowDefinition = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
};

export type NodeStatus = "idle" | "running" | "success" | "failed" | "waiting" | "skipped";

export type WorkflowNodeState = {
  status: NodeStatus;
  note: string;
  attempts: number;
  startedAt?: string;
  finishedAt?: string;
};

export type WorkflowRecord = {
  id: string;
  name: string;
  description: string;
  module: string;
  department_code: string;
  status: "draft" | "published" | "archived";
  is_active: boolean;
  definition: WorkflowDefinition;
  active_version_id?: string | null;
  active_version?: number | null;
  published_at?: string | null;
  published_by_name?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  execution_count?: number;
  failed_count?: number;
  waiting_count?: number;
};

export type WorkflowVersion = {
  id: string;
  workflow_id: string;
  version: number;
  definition: WorkflowDefinition;
  change_note: string;
  published_by_name: string;
  created_at: string;
};

export type WorkflowExecution = {
  id: string;
  workflow_id: string;
  version_id?: string | null;
  version_number?: number | null;
  workflow_name: string;
  module: string;
  department_code: string;
  mode: "test" | "live";
  status: "running" | "waiting" | "completed" | "failed" | "cancelled";
  triggered_by_name: string;
  context: Record<string, unknown>;
  node_states: Record<string, WorkflowNodeState>;
  pending_node_id: string;
  pending_node_label: string;
  pending_owner: string;
  error: string;
  started_at: string;
  finished_at?: string | null;
  logs?: WorkflowExecutionLog[];
};

export type WorkflowExecutionLog = {
  id?: string | number;
  node_id: string;
  level: "info" | "success" | "warning" | "error";
  message: string;
  created_at: string;
};

export type NodeTypeDefinition = {
  type: WorkflowNodeType;
  label: string;
  group: "Flow" | "People" | "Logic" | "Automation" | "Documents";
  description: string;
  defaultConfig: WorkflowNodeConfig;
};

export const NODE_TYPES: NodeTypeDefinition[] = [
  { type: "start", label: "Trigger", group: "Flow", description: "Workflow entry point", defaultConfig: {} },
  { type: "end", label: "End", group: "Flow", description: "Workflow completion", defaultConfig: {} },
  { type: "user_action", label: "User Action", group: "People", description: "A person completes a task", defaultConfig: { owner: "", department: "", role: "", permissions: { roles: "", departments: "" } } },
  { type: "department", label: "Department", group: "People", description: "Route work to a department", defaultConfig: { department: "", owner: "", permissions: { roles: "", departments: "" } } },
  { type: "approval", label: "Approval", group: "People", description: "Approval stage with approver", defaultConfig: { approvalStage: "", owner: "", department: "", role: "", permissions: { roles: "", departments: "" } } },
  { type: "rejection", label: "Rejection", group: "People", description: "Rejection path", defaultConfig: { owner: "", department: "", permissions: { roles: "", departments: "" } } },
  { type: "condition", label: "Condition", group: "Logic", description: "Evaluate field and branch", defaultConfig: { field: "", operator: "equals", value: "" } },
  { type: "branch", label: "Branch", group: "Logic", description: "Route by case value", defaultConfig: { field: "", value: "" } },
  { type: "parallel", label: "Parallel Execution", group: "Logic", description: "Run branches at the same time", defaultConfig: {} },
  { type: "merge", label: "Merge", group: "Logic", description: "Join parallel branches", defaultConfig: {} },
  { type: "wait_delay", label: "Wait / Delay", group: "Automation", description: "Pause before the next step", defaultConfig: { waitAmount: 1, waitUnit: "days" } },
  { type: "notification", label: "Notification", group: "Automation", description: "In-app notification", defaultConfig: { recipients: "", subject: "", template: "" } },
  { type: "email", label: "Email", group: "Automation", description: "Send an email", defaultConfig: { recipients: "", subject: "", template: "" } },
  { type: "document_upload", label: "Document Upload", group: "Documents", description: "Require a document upload", defaultConfig: { documentType: "", owner: "", required: true, permissions: { roles: "", departments: "" } } },
  { type: "document_verification", label: "Document Verification", group: "Documents", description: "Verify a submitted document", defaultConfig: { documentType: "", owner: "", department: "", required: true, permissions: { roles: "", departments: "" } } },
  { type: "api_integration", label: "API Integration", group: "Automation", description: "Call an external API or webhook", defaultConfig: { integrationKey: "", endpoint: "", method: "POST", retries: 1, timeoutHours: 1, simulateFailure: false } },
  { type: "ai_action", label: "AI Action", group: "Automation", description: "Run an AI step with a prompt", defaultConfig: { prompt: "", model: "gemini-2.5-flash" } },
  { type: "data_update", label: "Data Update", group: "Automation", description: "Update record fields", defaultConfig: { fields: "" } },
  { type: "assignment", label: "Assignment", group: "People", description: "Assign the record to a user", defaultConfig: { targetUser: "", owner: "", role: "", permissions: { roles: "", departments: "" } } },
  { type: "escalation", label: "Escalation", group: "People", description: "Escalate after a delay", defaultConfig: { escalateAfterHours: 24, escalateTo: "", owner: "" } },
];

export const NODE_TYPE_MAP: Record<WorkflowNodeType, NodeTypeDefinition> = Object.fromEntries(
  NODE_TYPES.map((item) => [item.type, item]),
) as Record<WorkflowNodeType, NodeTypeDefinition>;

export const NODE_GROUPS: NodeTypeDefinition["group"][] = ["Flow", "People", "Logic", "Automation", "Documents"];

export function nodeTypeLabel(type: string) {
  return NODE_TYPE_MAP[type as WorkflowNodeType]?.label || type.replaceAll("_", " ");
}

export function legacyTypeToNew(type: string): WorkflowNodeType {
  switch (type) {
    case "trigger": return "start";
    case "complete": return "end";
    case "task": return "user_action";
    case "approval": return "approval";
    case "condition": return "condition";
    case "notification": return "notification";
    case "integration": return "api_integration";
    default: return (NODE_TYPE_MAP[type as WorkflowNodeType] ? type : "user_action") as WorkflowNodeType;
  }
}

export function normalizeDefinition(raw: unknown): WorkflowDefinition {
  const record = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const nodesRaw = Array.isArray(record.nodes) ? record.nodes : [];
  const nodes: WorkflowNode[] = nodesRaw.map((item, index) => {
    const node = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const type = legacyTypeToNew(String(node.type || node.kind || "user_action"));
    const base = NODE_TYPE_MAP[type]?.defaultConfig || {};
    const config = (node.config && typeof node.config === "object" ? node.config : {}) as WorkflowNodeConfig;
    // carry legacy fields into config
    const merged: WorkflowNodeConfig = {
      ...base,
      ...(node.owner ? { owner: String(node.owner) } : {}),
      ...(node.integration ? { integrationKey: String(node.integration) } : {}),
      ...config,
      permissions: { ...(base.permissions || {}), ...(config.permissions || {}) },
    };
    if (node.simulateFailure === true) merged.simulateFailure = true;
    return {
      id: String(node.id || `node-${index + 1}`),
      type,
      title: String(node.title || node.label || NODE_TYPE_MAP[type]?.label || `Step ${index + 1}`).slice(0, 160),
      description: String(node.description || node.detail || "").slice(0, 600),
      x: Number.isFinite(Number(node.x)) ? Number(node.x) : 60 + index * 250,
      y: Number.isFinite(Number(node.y)) ? Number(node.y) : 220,
      config: merged,
    };
  });
  const ids = new Set(nodes.map((node) => node.id));
  const edgesRaw = Array.isArray(record.edges) ? record.edges : [];
  const edges: WorkflowEdge[] = edgesRaw.map((item, index) => {
    const edge = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      id: String(edge.id || `edge-${index + 1}`),
      source: String(edge.source || edge.from || ""),
      target: String(edge.target || edge.to || ""),
      label: String(edge.label || "Next").slice(0, 80),
      condition: edge.condition ? String(edge.condition).slice(0, 120) : undefined,
    };
  }).filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  return { nodes, edges };
}

export type ValidationIssue = { level: "error" | "warning"; nodeId?: string; message: string };

export function validateWorkflow(definition: WorkflowDefinition): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { nodes, edges } = definition;
  if (!nodes.length) return [{ level: "error", message: "The workflow has no nodes." }];
  const starts = nodes.filter((node) => node.type === "start");
  const ends = nodes.filter((node) => node.type === "end");
  if (starts.length !== 1) issues.push({ level: "error", message: `A workflow needs exactly one Start node (found ${starts.length}).` });
  if (ends.length < 1) issues.push({ level: "error", message: "A workflow needs at least one End node." });
  const ids = new Set(nodes.map((node) => node.id));
  const seen = new Set<string>();
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) issues.push({ level: "error", message: `Edge ${edge.id} points to a missing node.` });
    if (edge.source === edge.target) issues.push({ level: "error", message: "A node cannot connect to itself." });
    const key = `${edge.source}->${edge.target}:${edge.label || ""}`;
    if (seen.has(key)) issues.push({ level: "warning", message: "Duplicate connection found." });
    seen.add(key);
  }
  if (starts.length === 1) {
    const reachable = new Set<string>([starts[0].id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of edges) {
        if (reachable.has(edge.source) && !reachable.has(edge.target)) { reachable.add(edge.target); changed = true; }
      }
    }
    for (const node of nodes) {
      if (!reachable.has(node.id)) issues.push({ level: "error", nodeId: node.id, message: `"${node.title}" is not connected to Start.` });
    }
    const canReachEnd = new Set<string>(ends.map((node) => node.id));
    changed = true;
    while (changed) {
      changed = false;
      for (const edge of edges) {
        if (canReachEnd.has(edge.target) && !canReachEnd.has(edge.source)) { canReachEnd.add(edge.source); changed = true; }
      }
    }
    for (const node of nodes) {
      if (!canReachEnd.has(node.id)) issues.push({ level: "warning", nodeId: node.id, message: `"${node.title}" cannot reach an End node.` });
    }
  }
  for (const node of nodes) {
    const out = edges.filter((edge) => edge.source === node.id);
    if (["approval", "user_action", "department", "document_upload", "document_verification", "document", "assignment"].includes(node.type)) {
      if (!node.config.owner && !node.config.department && !node.config.role && !node.config.assignees && !node.config.targetUser) {
        issues.push({ level: "warning", nodeId: node.id, message: `"${node.title}" has no owner, role or department."` });
      }
    }
    if (["approval", "department", "user_action", "document_verification"].includes(node.type) && out.length === 0 && node.type !== "end") {
      issues.push({ level: "error", nodeId: node.id, message: `"${node.title}" has no outgoing connection.` });
    }
    if (node.type === "condition") {
      if (!node.config.field || !node.config.operator || node.config.value === undefined || node.config.value === "") {
        issues.push({ level: "error", nodeId: node.id, message: `"${node.title}" needs a field, operator and value.` });
      }
      if (out.length < 2) issues.push({ level: "warning", nodeId: node.id, message: `"${node.title}" should have at least two branches.` });
    }
    if (node.type === "parallel" && out.length < 2) issues.push({ level: "warning", nodeId: node.id, message: `"${node.title}" should have at least two parallel branches.` });
    if (node.type === "api_integration" && !node.config.endpoint && !node.config.integrationKey) {
      issues.push({ level: "warning", nodeId: node.id, message: `"${node.title}" has no integration or endpoint configured.` });
    }
    if (node.type === "ai_action" && !node.config.prompt) {
      issues.push({ level: "warning", nodeId: node.id, message: `"${node.title}" has no AI prompt configured.` });
    }
    if (node.type !== "start" && node.type !== "end" && !edges.some((edge) => edge.target === node.id)) {
      issues.push({ level: "error", nodeId: node.id, message: `"${node.title}" has no incoming connection.` });
    }
  }
  return issues;
}

export function autoLayout(nodes: WorkflowNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  if (!nodes.length) return nodes;
  const incoming = new Map<string, number>();
  nodes.forEach((node) => incoming.set(node.id, 0));
  edges.forEach((edge) => incoming.set(edge.target, (incoming.get(edge.target) || 0) + 1));
  const levels = new Map<string, number>();
  const starts = nodes.filter((node) => node.type === "start");
  const roots = starts.length ? starts : nodes.filter((node) => (incoming.get(node.id) || 0) === 0);
  const queue: string[] = roots.map((node) => node.id);
  roots.forEach((node) => levels.set(node.id, 0));
  let guard = 0;
  while (queue.length && guard < 2000) {
    guard += 1;
    const id = queue.shift()!;
    const level = levels.get(id) || 0;
    for (const edge of edges.filter((item) => item.source === id)) {
      const next = Math.max(levels.get(edge.target) || 0, level + 1);
      if (levels.get(edge.target) !== next) { levels.set(edge.target, next); queue.push(edge.target); }
    }
  }
  const columns = new Map<number, WorkflowNode[]>();
  nodes.forEach((node) => {
    const level = levels.get(node.id) ?? 0;
    if (!columns.has(level)) columns.set(level, []);
    columns.get(level)!.push(node);
  });
  const positioned = new Map<string, { x: number; y: number }>();
  [...columns.entries()].sort((a, b) => a[0] - b[0]).forEach(([level, column]) => {
    const offset = (column.length - 1) / 2;
    column.forEach((node, index) => {
      positioned.set(node.id, { x: 40 + level * 280, y: 240 + (index - offset) * 190 });
    });
  });
  return nodes.map((node) => ({ ...node, ...(positioned.get(node.id) || {}) }));
}
