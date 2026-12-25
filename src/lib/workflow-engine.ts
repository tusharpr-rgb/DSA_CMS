import type { WorkflowDefinition, WorkflowEdge, WorkflowNode, WorkflowNodeState } from "./workflow-types";

export type EngineLog = { nodeId: string; level: "info" | "success" | "warning" | "error"; message: string };
export type EngineOptions = {
  mode: "test" | "live";
  autoApprove?: boolean;
  resumeFrom?: string;
  decision?: "approved" | "rejected";
  initialStates?: Record<string, WorkflowNodeState>;
};
export type EngineResult = {
  status: "completed" | "failed" | "waiting";
  nodeStates: Record<string, WorkflowNodeState>;
  logs: EngineLog[];
  pendingNodeId: string;
  pendingNodeLabel: string;
  pendingOwner: string;
  error: string;
};

const now = () => new Date().toISOString();

function readField(context: Record<string, unknown>, path: string): unknown {
  if (!path) return undefined;
  return path.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object" && key in (value as Record<string, unknown>)) return (value as Record<string, unknown>)[key];
    return undefined;
  }, context);
}

function compare(actual: unknown, operator: string, expected: string): boolean {
  const left = actual === undefined || actual === null ? "" : String(actual);
  const right = String(expected ?? "");
  switch (operator) {
    case "not_equals": return left.toLowerCase() !== right.toLowerCase();
    case "contains": return left.toLowerCase().includes(right.toLowerCase());
    case "greater_than": return Number(left) > Number(right);
    case "less_than": return Number(left) < Number(right);
    case "exists": return left.length > 0;
    default: return left.toLowerCase() === right.toLowerCase();
  }
}

function branchMatches(edge: WorkflowEdge, result: boolean | string): boolean {
  const label = `${edge.label || ""}`.trim().toLowerCase();
  const cond = `${edge.condition || ""}`.trim().toLowerCase();
  const keys = [label, cond].filter(Boolean);
  if (typeof result === "boolean") {
    const truthy = ["yes", "true", "approved", "approved_by", "pass", "matched"];
    return keys.some((key) => result ? truthy.includes(key) : ["no", "false", "rejected", "fail", "else", "default"].includes(key));
  }
  return keys.includes(String(result).toLowerCase());
}

export function runWorkflow(definition: WorkflowDefinition, context: Record<string, unknown>, options: EngineOptions): EngineResult {
  const nodes = new Map(definition.nodes.map((node) => [node.id, node]));
  const states: Record<string, WorkflowNodeState> = { ...(options.initialStates || {}) };
  const logs: EngineLog[] = [];
  const log = (nodeId: string, level: EngineLog["level"], message: string) => logs.push({ nodeId, level, message });
  const set = (id: string, patch: Partial<WorkflowNodeState>) => {
    const previous: WorkflowNodeState = states[id] || { attempts: 0, note: "", status: "idle" };
    states[id] = { ...previous, ...patch };
  };
  const start = definition.nodes.find((node) => node.type === "start");
  if (!start) {
    return { status: "failed", nodeStates: states, logs: [{ nodeId: "", level: "error", message: "Workflow has no Start node." }], pendingNodeId: "", pendingNodeLabel: "", pendingOwner: "", error: "Workflow has no Start node." };
  }
  const queue: string[] = [];
  if (options.resumeFrom) {
    const resumeNode = nodes.get(options.resumeFrom);
    if (!resumeNode) return { status: "failed", nodeStates: states, logs: [{ nodeId: "", level: "error", message: "Pending node was removed from this workflow version." }], pendingNodeId: "", pendingNodeLabel: "", pendingOwner: "", error: "Pending node not found." };
    set(resumeNode.id, { status: "success", note: options.decision === "rejected" ? "Rejected" : "Approved", finishedAt: now() });
    log(resumeNode.id, "info", `${resumeNode.title}: ${options.decision || "approved"} by actor.`);
    const nextEdges = pickEdges(resumeNode, definition.edges, options.decision === "rejected" ? "rejected" : "approved");
    nextEdges.forEach((edge) => queue.push(edge.target));
  } else {
    queue.push(start.id);
  }

  const visited = new Map<string, number>();
  let steps = 0;
  while (queue.length) {
    steps += 1;
    if (steps > 500) { log("", "error", "Execution stopped: step limit reached (possible loop)."); return finish("failed", "Step limit reached. Check the workflow for loops."); }
    const id = queue.shift()!;
    const node = nodes.get(id);
    if (!node) continue;
    const key = id;
    visited.set(key, (visited.get(key) || 0) + 1);
    if (visited.get(key)! > 6) continue;
    const outEdges = definition.edges.filter((edge) => edge.source === id);
    set(id, { status: "running", startedAt: now(), note: "", finishedAt: undefined });
    log(id, "info", `${node.title} started (${node.type.replaceAll("_", " ")}).`);

    if (node.type === "start") {
      set(id, { status: "success", finishedAt: now(), note: "Triggered" });
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "end") {
      set(id, { status: "success", finishedAt: now(), note: "Completed" });
      log(id, "success", `${node.title} reached. Workflow finished.`);
      continue;
    }
    if (node.type === "condition") {
      const actual = readField(context, node.config.field || "");
      const result = compare(actual, node.config.operator || "equals", node.config.value || "");
      set(id, { status: "success", finishedAt: now(), note: result ? "True" : "False" });
      log(id, "success", `${node.title}: ${node.config.field} ${node.config.operator} ${node.config.value} → ${result}`);
      let selected = outEdges.filter((edge) => branchMatches(edge, result));
      if (!selected.length) selected = result ? [outEdges[0]].filter(Boolean) : outEdges.filter((edge) => branchMatches(edge, false));
      if (!selected.length) selected = [outEdges[outEdges.length - 1]].filter(Boolean);
      selected.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "branch") {
      const actual = String(readField(context, node.config.field || "") ?? "");
      set(id, { status: "success", finishedAt: now(), note: actual });
      log(id, "success", `${node.title}: routed by ${node.config.field || "branch value"} = ${actual || "(empty)"}`);
      let selected = outEdges.filter((edge) => branchMatches(edge, actual));
      if (!selected.length) selected = [outEdges.find((edge) => /else|default/i.test(edge.label || "")) || outEdges[0]].filter(Boolean);
      selected.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "parallel") {
      set(id, { status: "success", finishedAt: now(), note: `${outEdges.length} branches` });
      log(id, "success", `${node.title}: started ${outEdges.length} parallel branches.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "merge") {
      set(id, { status: "success", finishedAt: now(), note: "Branches joined" });
      log(id, "success", `${node.title}: parallel branches joined.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "wait_delay") {
      const amount = node.config.waitAmount || 1;
      const unit = node.config.waitUnit || "hours";
      set(id, { status: "success", finishedAt: now(), note: `Waited ${amount} ${unit}` });
      log(id, "info", `${node.title}: wait ${amount} ${unit} recorded (time skipped in this run).`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "api_integration") {
      const retries = Math.max(0, Number(node.config.retries || 0));
      let attempt = 0;
      while (attempt < retries) {
        attempt += 1;
        log(id, "warning", `${node.title}: attempt ${attempt} failed (${node.config.integrationKey || "API"}), retrying…`);
      }
      if (node.config.simulateFailure || (!node.config.endpoint && !node.config.integrationKey)) {
        set(id, { status: "failed", attempts: attempt + 1, finishedAt: now(), note: "Integration failed" });
        log(id, "error", `${node.title}: integration failed after ${attempt + 1} attempt(s).`);
        return finish("failed", `${node.title}: integration failed after ${attempt + 1} attempt(s).`);
      }
      set(id, { status: "success", attempts: attempt + 1, finishedAt: now(), note: `${node.config.method || "POST"} ${node.config.endpoint || node.config.integrationKey}` });
      log(id, "success", `${node.title}: ${node.config.method || "POST"} ${node.config.endpoint || node.config.integrationKey} completed.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "notification" || node.type === "email") {
      set(id, { status: "success", finishedAt: now(), note: `Sent to ${node.config.recipients || "record owner"}` });
      log(id, "success", `${node.title}: ${node.type === "email" ? "email" : "notification"} queued for ${node.config.recipients || "record owner"}.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "ai_action") {
      if (!node.config.prompt) {
        set(id, { status: "failed", finishedAt: now(), note: "Missing prompt" });
        log(id, "error", `${node.title}: no prompt configured.`);
        return finish("failed", `${node.title}: no prompt configured.`);
      }
      set(id, { status: "success", finishedAt: now(), note: `Model ${node.config.model || "default"}` });
      log(id, "success", `${node.title}: AI step prepared with ${node.config.model || "default model"}.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "data_update") {
      set(id, { status: "success", finishedAt: now(), note: node.config.fields || "Record updated" });
      log(id, "success", `${node.title}: updated ${node.config.fields || "record fields"}.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    if (node.type === "escalation") {
      set(id, { status: "success", finishedAt: now(), note: `Escalate to ${node.config.escalateTo || "supervisor"}` });
      log(id, "warning", `${node.title}: escalation after ${node.config.escalateAfterHours || 24}h to ${node.config.escalateTo || "supervisor"}.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }

    // Human steps: approval, rejection, user_action, department, document, assignment
    const requiresHuman = ["approval", "rejection", "user_action", "department", "document_upload", "document_verification", "assignment"].includes(node.type);
    if (requiresHuman) {
      // If condition is configured on a human node, evaluate routing like a condition.
      if (node.config.field && node.config.operator && node.config.value !== undefined && node.config.value !== "") {
        const result = compare(readField(context, node.config.field), node.config.operator, node.config.value);
        set(id, { status: "success", finishedAt: now(), note: result ? "Approved" : "Rejected" });
        log(id, "success", `${node.title}: ${result ? "approved" : "rejected"} by rule.`);
        let selected = outEdges.filter((edge) => branchMatches(edge, result));
        if (!selected.length) selected = result ? outEdges.slice(0, 1) : outEdges.filter((edge) => branchMatches(edge, false));
        if (!selected.length) selected = outEdges;
        selected.forEach((edge) => queue.push(edge.target));
        continue;
      }
      if (options.mode === "live" && !options.autoApprove) {
        set(id, { status: "waiting", note: `Waiting for ${node.config.owner || node.config.role || node.config.department || "assigned user"}` });
        log(id, "info", `${node.title}: waiting for ${node.config.owner || node.config.role || node.config.department || "assigned user"}.`);
        return finish("waiting", "", id);
      }
      set(id, { status: "success", finishedAt: now(), note: `${node.config.owner || node.config.role || node.config.department || "Auto"}${options.mode === "test" ? " (test approval)" : ""}` });
      log(id, "success", `${node.title}: completed by ${node.config.owner || node.config.role || node.config.department || "assigned user"}${options.mode === "test" ? " (test mode)" : ""}.`);
      outEdges.forEach((edge) => queue.push(edge.target));
      continue;
    }
    set(id, { status: "success", finishedAt: now() });
    outEdges.forEach((edge) => queue.push(edge.target));
  }
  return finish("completed", "");

  function pickEdges(node: WorkflowNode, edges: WorkflowEdge[], result: boolean | string) {
    const out = edges.filter((edge) => edge.source === node.id);
    let selected = out.filter((edge) => branchMatches(edge, result));
    if (!selected.length && typeof result === "string" && result === "rejected") selected = out.filter((edge) => /reject|no|false|else|return/i.test(`${edge.label} ${edge.condition || ""}`));
    if (!selected.length && typeof result === "string" && result === "approved") selected = out.filter((edge) => /approv|yes|true|next|clear/i.test(`${edge.label} ${edge.condition || ""}`));
    if (!selected.length) selected = out;
    return selected;
  }

  function finish(status: EngineResult["status"], error: string, pendingNodeId = ""): EngineResult {
    const pendingNode = pendingNodeId ? nodes.get(pendingNodeId) : undefined;
    return {
      status,
      nodeStates: states,
      logs,
      pendingNodeId,
      pendingNodeLabel: pendingNode?.title || "",
      pendingOwner: pendingNode ? (pendingNode.config.owner || pendingNode.config.role || pendingNode.config.department || "Assigned user") : "",
      error,
    };
  }
}
