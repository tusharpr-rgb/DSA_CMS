import type { WorkflowDefinition, WorkflowNodeState } from "./workflow-types";
import type { Session } from "./auth";
import { isWorkflowAdmin } from "./workflow-auth";

export function publicDefinition(definition: WorkflowDefinition, admin: boolean): WorkflowDefinition {
  if (admin) return definition;
  return {
    nodes: definition.nodes.map((node) => ({
      ...node,
      config: {
        owner: node.config.owner,
        department: node.config.department,
        role: node.config.role,
        stageKey: node.config.stageKey,
        approvalStage: node.config.approvalStage,
        documentType: node.config.documentType,
        required: node.config.required,
        waitAmount: node.config.waitAmount,
        waitUnit: node.config.waitUnit,
      },
    })),
    edges: definition.edges,
  };
}

export function parseBoolean(value: string | null | undefined) {
  return value === "true" || value === "1";
}

const EXIT_STAGE_INDEX: Record<string, number> = { hrver: 0, mgr: 1, it: 2, store: 3, fin: 4, hr: 5, ap: 6 };
const EXIT_STATUS_INDEX: Record<string, number> = {
  hr_verification: 0,
  manager_clearance: 1,
  departmental: 2,
  hr_clearance: 5,
  final_approval: 6,
};

export function deriveExitProgress(definition: WorkflowDefinition, status: string): Record<string, WorkflowNodeState> {
  const states: Record<string, WorkflowNodeState> = {};
  const done = status === "completed";
  const closed = status === "rejected" || status === "cancelled";
  const paused = status === "returned" || status === "on_hold";
  const currentIndex = EXIT_STATUS_INDEX[status];
  const now = new Date().toISOString();
  for (const node of definition.nodes) {
    const stage = node.config.stageKey;
    if (node.type === "start") {
      states[node.id] = { status: status ? "success" : "idle", note: status ? "Submitted" : "", attempts: 0, finishedAt: status ? now : undefined };
      continue;
    }
    if (node.type === "end") {
      states[node.id] = { status: done ? "success" : closed ? "skipped" : "idle", note: done ? "Completed" : closed ? status : "", attempts: 0 };
      continue;
    }
    if (stage && stage in EXIT_STAGE_INDEX) {
      const index = EXIT_STAGE_INDEX[stage];
      if (done) { states[node.id] = { status: "success", note: "Cleared", attempts: 1, finishedAt: now }; continue; }
      if (closed) { states[node.id] = { status: index <= (currentIndex ?? 0) ? "success" : "skipped", note: closed ? status : "", attempts: 0 }; continue; }
      if (currentIndex === undefined) { states[node.id] = { status: paused ? "waiting" : "idle", note: paused ? "Case paused" : "", attempts: 0 }; continue; }
      if (status === "departmental" && ["it", "store", "fin"].includes(stage)) {
        states[node.id] = { status: "running", note: "Clearance in progress", attempts: 0, startedAt: now };
      } else if (index < currentIndex || (status === "hr_clearance" && ["it", "store", "fin"].includes(stage))) {
        states[node.id] = { status: "success", note: "Cleared", attempts: 1, finishedAt: now };
      } else if (index === currentIndex) {
        states[node.id] = { status: "running", note: "Current stage", attempts: 0, startedAt: now };
      } else {
        states[node.id] = { status: "idle", note: "Pending", attempts: 0 };
      }
      continue;
    }
    if (node.type === "parallel") {
      const finished = done || (currentIndex !== undefined && currentIndex > 2) || closed;
      states[node.id] = { status: finished ? "success" : currentIndex === 2 ? "success" : "idle", note: currentIndex === 2 ? "Running" : "", attempts: 0 };
    } else if (node.type === "merge") {
      const finished = done || (currentIndex !== undefined && currentIndex >= 5) || closed;
      states[node.id] = { status: finished ? "success" : "idle", note: "", attempts: 0 };
    } else if (node.type === "email" || node.type === "notification") {
      states[node.id] = { status: done ? "success" : "idle", note: done ? "Sent" : "", attempts: 0 };
    } else if (stage) {
      states[node.id] = { status: "idle", note: "", attempts: 0 };
    }
  }
  return states;
}

export function adminOnly(session: Session) {
  return isWorkflowAdmin(session);
}

export function canSeeWorkflow(session: Session, workflow: { status: string; is_active: boolean; module: string; department_code: string }, canViewModule: (session: Session, module: string, departmentCode: string) => boolean) {
  if (isWorkflowAdmin(session)) return true;
  if (workflow.status !== "published" || !workflow.is_active) return false;
  return canViewModule(session, workflow.module, workflow.department_code || "");
}
