"use client";

import { useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock3, LoaderCircle, ShieldCheck, Workflow } from "lucide-react";
import type {
  WorkflowDefinition, WorkflowExecution, WorkflowNodeState, WorkflowRecord, WorkflowExecutionLog,
} from "@/lib/workflow-types";
import { nodeTypeLabel } from "@/lib/workflow-types";

const NODE_W = 196;
const NODE_H = 84;
const GAP_X = 70;
const GAP_Y = 40;

const statusStyle: Record<string, string> = {
  success: "border-emerald-300 bg-emerald-50 text-emerald-800",
  running: "border-blue-300 bg-blue-50 text-blue-800",
  waiting: "border-amber-300 bg-amber-50 text-amber-800",
  failed: "border-rose-300 bg-rose-50 text-rose-800",
  skipped: "border-slate-200 bg-slate-50 text-slate-400",
  idle: "border-slate-200 bg-white text-slate-600",
};

const statusLabel: Record<string, string> = {
  success: "Done", running: "In progress", waiting: "Waiting", failed: "Failed", skipped: "Skipped", idle: "Pending",
};

function computeLayout(definition: WorkflowDefinition) {
  const levels = new Map<string, number>();
  const start = definition.nodes.find((node) => node.type === "start") || definition.nodes[0];
  const queue: string[] = start ? [start.id] : [];
  if (start) levels.set(start.id, 0);
  let guard = 0;
  while (queue.length && guard < 500) {
    guard += 1;
    const id = queue.shift()!;
    const level = levels.get(id) || 0;
    for (const edge of definition.edges.filter((item) => item.source === id)) {
      const next = Math.max(levels.get(edge.target) ?? 0, level + 1);
      if (levels.get(edge.target) !== next && next < 14) { levels.set(edge.target, next); queue.push(edge.target); }
    }
  }
  for (const node of definition.nodes) if (!levels.has(node.id)) levels.set(node.id, 0);
  const columns = new Map<number, string[]>();
  for (const node of definition.nodes) {
    const level = levels.get(node.id) || 0;
    if (!columns.has(level)) columns.set(level, []);
    columns.get(level)!.push(node.id);
  }
  const positions = new Map<string, { x: number; y: number }>();
  const maxRows = Math.max(1, ...[...columns.values()].map((items) => items.length));
  [...columns.entries()].sort((a, b) => a[0] - b[0]).forEach(([level, ids]) => {
    const offset = (maxRows - ids.length) / 2;
    ids.forEach((id, index) => positions.set(id, { x: 24 + level * (NODE_W + GAP_X), y: 24 + (index + offset) * (NODE_H + GAP_Y) }));
  });
  return { positions, width: 24 * 2 + Math.max(1, columns.size) * NODE_W + Math.max(0, columns.size - 1) * GAP_X, height: 24 * 2 + maxRows * NODE_H + (maxRows - 1) * GAP_Y };
}

export function WorkflowProgressDiagram({
  definition, nodeStates, title, subtitle, canViewTechnical = false, compact = false, emptyText = "No workflow diagram is available for this module.",
}: {
  definition: WorkflowDefinition | null | undefined;
  nodeStates?: Record<string, WorkflowNodeState>;
  title?: string;
  subtitle?: string;
  canViewTechnical?: boolean;
  compact?: boolean;
  emptyText?: string;
}) {
  const [selectedId, setSelectedId] = useState("");
  const layout = useMemo(() => definition ? computeLayout(definition) : null, [definition]);
  if (!definition || !definition.nodes.length || !layout) {
    return <div className="border border-slate-200 bg-slate-50 p-4 text-[11px] text-slate-500">{emptyText}</div>;
  }
  const selected = definition.nodes.find((node) => node.id === selectedId) || null;
  const states = nodeStates || {};
  return (
    <section className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#b81720]"><Workflow size={11} />Workflow</span>
            <h4 className="text-xs font-semibold text-slate-800">{title || definition ? title || "Clearance workflow" : "Workflow"}</h4>
          </div>
          {subtitle && <p className="mt-1 text-[10px] text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[9px] text-slate-500">
          {(["success", "running", "waiting", "failed", "idle"] as const).map((key) => <span key={key} className="inline-flex items-center gap-1"><i className={`h-2 w-2 border ${statusStyle[key]}`} />{statusLabel[key]}</span>)}
        </div>
      </div>
      <div className="grid gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_240px]">
        <div className="wf-dot-grid overflow-auto border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px]">
          <div className="relative" style={{ width: layout.width, height: layout.height }}>
            <svg className="pointer-events-none absolute inset-0" width={layout.width} height={layout.height} aria-hidden="true">
              <defs><marker id="wfctx-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#94a3b8" /></marker></defs>
              {definition.edges.map((edge, index) => {
                const from = layout.positions.get(edge.source);
                const to = layout.positions.get(edge.target);
                if (!from || !to) return null;
                const sameCol = Math.abs(from.x - to.x) < 10;
                const x1 = sameCol ? from.x + NODE_W / 2 : from.x + NODE_W;
                const y1 = sameCol ? from.y + NODE_H : from.y + NODE_H / 2;
                const x2 = sameCol ? to.x + NODE_W / 2 : to.x;
                const y2 = sameCol ? to.y : to.y + NODE_H / 2;
                const path = sameCol
                  ? `M${x1} ${y1} C${x1} ${y1 + 30},${x2} ${y2 - 30},${x2} ${y2}`
                  : `M${x1} ${y1} C${x1 + 34} ${y1},${x2 - 34} ${y2},${x2} ${y2}`;
                return <g key={`${edge.id}-${index}`}>
                  <path d={path} fill="none" stroke="#94a3b8" strokeWidth="1.6" markerEnd="url(#wfctx-arrow)" />
                  {edge.label && edge.label !== "Next" && <text x={sameCol ? x1 + 8 : (x1 + x2) / 2} y={sameCol ? (y1 + y2) / 2 : (y1 + y2) / 2 - 5} textAnchor="middle" fontSize="9" fill="#64748b">{edge.label}</text>}
                </g>;
              })}
            </svg>
            {definition.nodes.map((node, index) => {
              const pos = layout.positions.get(node.id) || { x: 0, y: 0 };
              const state = states[node.id];
              const status = state?.status || "idle";
              const active = selectedId === node.id;
              return <button key={node.id} type="button" onClick={() => setSelectedId(node.id)} title={node.description}
                style={{ left: pos.x, top: pos.y, width: NODE_W, height: NODE_H }}
                className={`absolute flex flex-col border-2 p-2 text-left shadow-sm transition hover:shadow-md ${statusStyle[status] || statusStyle.idle} ${active ? "ring-2 ring-[#d71920]/40" : ""}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[8px] font-bold uppercase tracking-wider opacity-80">{index + 1} · {nodeTypeLabel(node.type)}</span>
                  {status === "running" ? <LoaderCircle size={11} className="animate-spin" /> : status === "success" ? <CheckCircle2 size={11} /> : status === "failed" ? <AlertTriangle size={11} /> : status === "waiting" ? <Clock3 size={11} /> : null}
                </div>
                <b className="mt-1 line-clamp-2 text-[10px] leading-3.5">{node.title}</b>
                {!compact && <span className="mt-auto truncate text-[9px] opacity-80">{node.config.owner || node.config.role || node.config.department || nodeTypeLabel(node.type)}</span>}
              </button>;
            })}
          </div>
        </div>
        <aside className="border border-slate-200 bg-slate-50/60 p-3 text-[10px]">
          {selected ? <div className="space-y-2">
            <h5 className="text-[11px] font-semibold text-slate-800">{selected.title}</h5>
            <div className="space-y-1.5 text-slate-600">
              <p><span className="text-slate-400">Type:</span> {nodeTypeLabel(selected.type)}</p>
              <p><span className="text-slate-400">Owner:</span> {selected.config.owner || selected.config.role || selected.config.department || "Assigned team"}</p>
              {selected.config.department && <p><span className="text-slate-400">Department:</span> {selected.config.department}</p>}
              {selected.config.approvalStage && <p><span className="text-slate-400">Approval stage:</span> {selected.config.approvalStage}</p>}
              {selected.description && <p className="leading-4"><span className="text-slate-400">What happens:</span> {selected.description}</p>}
              {states[selected.id] && <p><span className="text-slate-400">Status:</span> <b>{statusLabel[states[selected.id].status]}</b>{states[selected.id].note ? ` · ${states[selected.id].note}` : ""}</p>}
              {canViewTechnical && selected.config.stageKey && <p><span className="text-slate-400">Stage key:</span> {selected.config.stageKey}</p>}
              {canViewTechnical && selected.config.permissions && (selected.config.permissions.roles || selected.config.permissions.departments) && <p><span className="text-slate-400">Permissions:</span> {[selected.config.permissions.roles, selected.config.permissions.departments].filter(Boolean).join(" · ")}</p>}
            </div>
          </div> : <div className="text-slate-500">
            <h5 className="text-[11px] font-semibold text-slate-800">Stage details</h5>
            <p className="mt-2 leading-4">Click a stage to see its owner, department and current status. {canViewTechnical ? "Full technical workflow settings are shown to DSA Super Admin." : "Workflow editing is restricted to DSA Super Admin."}</p>
          </div>}
        </aside>
      </div>
    </section>
  );
}

export function WorkflowDependencyGraph(props: { definition: WorkflowDefinition | null | undefined; nodeStates?: Record<string, WorkflowNodeState>; title?: string; canViewTechnical?: boolean }) {
  return <WorkflowProgressDiagram {...props} />;
}

export function ApprovalTimeline({ items }: { items: { label: string; owner?: string; status?: string; note?: string; time?: string }[] }) {
  if (!items.length) return <div className="text-[10px] text-slate-400">No approval activity yet.</div>;
  return <ol className="space-y-2">
    {items.map((item, index) => <li key={`${item.label}-${index}`} className="flex gap-2 text-[10px]">
      <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${item.status === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : item.status === "waiting" || item.status === "running" ? "border-amber-300 bg-amber-50 text-amber-700" : item.status === "failed" ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-400"}`}>{item.status === "success" ? "✓" : index + 1}</span>
      <span className="min-w-0"><b className="block text-slate-800">{item.label}</b><span className="text-slate-500">{item.owner || "Unassigned"}{item.note ? ` · ${item.note}` : ""}{item.time ? ` · ${item.time}` : ""}</span></span>
    </li>)}
  </ol>;
}

export function WorkflowExecutionViewer({ execution, definition }: { execution: WorkflowExecution; definition?: WorkflowDefinition | null }) {
  const [showLogs, setShowLogs] = useState(true);
  const states = execution.node_states || {};
  const logs: WorkflowExecutionLog[] = execution.logs || [];
  const statusColor = execution.status === "completed" ? "text-emerald-700" : execution.status === "failed" ? "text-rose-700" : execution.status === "waiting" ? "text-amber-700" : "text-blue-700";
  return <div className="space-y-2 text-[10px]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><b className="text-[11px] text-slate-800">{execution.workflow_name || "Workflow"} · {execution.mode} run</b><span className={`ml-2 font-semibold uppercase ${statusColor}`}>{execution.status}</span></div>
      <span className="text-slate-500">{new Date(execution.started_at).toLocaleString()}{execution.version_number ? ` · v${execution.version_number}` : ""}{execution.triggered_by_name ? ` · ${execution.triggered_by_name}` : ""}</span>
    </div>
    {execution.error && <div className="flex items-center gap-1.5 border border-rose-200 bg-rose-50 px-2 py-1 text-rose-700"><AlertTriangle size={12} />{execution.error}</div>}
    {execution.pending_node_label && <div className="flex items-center gap-1.5 border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800"><Clock3 size={12} />Waiting at “{execution.pending_node_label}” for {execution.pending_owner || "assigned user"}.</div>}
    {definition && <div className="flex flex-wrap gap-1.5">{definition.nodes.map((node) => {
      const status = states[node.id]?.status || "idle";
      return <span key={node.id} className={`border px-1.5 py-0.5 text-[9px] ${statusStyle[status] || statusStyle.idle}`} title={states[node.id]?.note || ""}>{node.title} · {statusLabel[status]}</span>;
    })}</div>}
    <button type="button" onClick={() => setShowLogs((value) => !value)} className="text-[9px] font-medium text-[#E21521] hover:underline">{showLogs ? "Hide execution logs" : `Show execution logs (${logs.length})`}</button>
    {showLogs && <div className="max-h-52 space-y-1 overflow-y-auto border border-slate-200 bg-slate-50 p-2 font-mono text-[9px]">
      {logs.length ? logs.map((log, index) => <div key={`${log.id}-${index}`} className={log.level === "error" ? "text-rose-700" : log.level === "success" ? "text-emerald-700" : log.level === "warning" ? "text-amber-700" : "text-slate-600"}>
        <span className="text-slate-400">{new Date(log.created_at).toLocaleTimeString()}</span> [{log.level}] {log.message}
      </div>) : <span className="text-slate-400">No logs recorded.</span>}
    </div>}
  </div>;
}

export function WorkflowOverview({ summary, onOpen }: { summary: { total?: number; published?: number; active?: number; pending_approvals?: number; failed?: number; completed?: number; running?: number; recent?: { id: string; workflow_id: string; workflow_name: string; module: string; mode: string; status: string; pending_node_label: string; pending_owner: string; error: string; triggered_by_name: string; started_at: string }[] } | null; onOpen?: (workflowId: string) => void }) {
  if (!summary) return <div className="surface p-4 text-xs text-slate-500">Workflow health is loading…</div>;
  const cards = [
    { label: "Workflows", value: summary.total || 0, icon: Workflow, tone: "text-slate-700" },
    { label: "Published & active", value: summary.active || 0, icon: ShieldCheck, tone: "text-emerald-700" },
    { label: "Pending approvals", value: summary.pending_approvals || 0, icon: Clock3, tone: "text-amber-700" },
    { label: "Failed executions", value: summary.failed || 0, icon: AlertTriangle, tone: "text-rose-700" },
    { label: "Completed runs", value: summary.completed || 0, icon: Activity, tone: "text-blue-700" },
  ];
  return <section className="surface">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
      <div><h2 className="text-sm font-semibold">Workflow health</h2><p className="mt-0.5 text-[10px] text-slate-500">Live workflow engine status: pending approvals, failures and recent executions.</p></div>
      <span className="inline-flex items-center gap-1.5 text-[9px] text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500" />Connected to execution engine</span>
    </div>
    <div className="grid gap-2 p-3 sm:grid-cols-3 xl:grid-cols-5">
      {cards.map(({ label, value, icon: Icon, tone }) => <div key={label} className="border border-slate-200 bg-slate-50/60 p-3">
        <div className="flex items-center justify-between"><span className="text-[9px] uppercase tracking-wide text-slate-400">{label}</span><Icon size={13} className={tone} /></div>
        <b className={`mt-2 block text-lg ${tone}`}>{value}</b>
      </div>)}
    </div>
    <div className="overflow-x-auto border-t border-slate-100">
      <table className="w-full min-w-[620px] text-left text-[10px]">
        <thead><tr className="bg-slate-50/70 text-[9px] uppercase tracking-wide text-slate-400"><th className="px-4 py-2 font-medium">Execution</th><th className="px-3 py-2 font-medium">Module</th><th className="px-3 py-2 font-medium">Mode</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Waiting at</th><th className="px-3 py-2 font-medium">Started</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {(summary.recent || []).slice(0, 6).map((item) => <tr key={item.id} onClick={() => onOpen?.(item.workflow_id)} className="cursor-pointer hover:bg-slate-50">
            <td className="px-4 py-2 font-medium text-slate-700">{item.workflow_name}</td>
            <td className="px-3 py-2 text-slate-500">{item.module.replaceAll("_", " ")}</td>
            <td className="px-3 py-2 text-slate-500">{item.mode}</td>
            <td className="px-3 py-2"><span className={item.status === "completed" ? "font-medium text-emerald-700" : item.status === "failed" ? "font-medium text-rose-700" : item.status === "waiting" ? "font-medium text-amber-700" : "font-medium text-blue-700"}>{item.status}</span></td>
            <td className="px-3 py-2 text-slate-500">{item.pending_node_label ? `${item.pending_node_label} · ${item.pending_owner}` : "—"}</td>
            <td className="px-3 py-2 text-slate-500">{new Date(item.started_at).toLocaleString()}</td>
          </tr>)}
          {!(summary.recent || []).length && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">No workflow executions yet. Run a test from Workflow Builder.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}

export function workflowModuleLabel(module: string) {
  return ({ exit: "Employee Exit", department_request: "Department Requests", hr_task: "HR Tasks", general: "General" } as Record<string, string>)[module] || module.replaceAll("_", " ");
}

export type { WorkflowRecord };
