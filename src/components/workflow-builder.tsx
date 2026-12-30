"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  AlertTriangle, ArrowLeft, Bell, Building2, Check, CheckCircle2, Clock3, Database, Download,
  FileCheck, GitBranch, GitMerge, History, Layers, LoaderCircle, Mail, Maximize2, MousePointer2,
  Play, Plug, Plus, RotateCcw, Save, Search, Send, ShieldCheck, Sparkles, Split, Square,
  Trash2, TrendingUp, Upload, User, UserPlus, Workflow, X, XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  NODE_GROUPS, NODE_TYPES, NODE_TYPE_MAP, autoLayout, nodeTypeLabel, validateWorkflow,
  type ValidationIssue, type WorkflowDefinition, type WorkflowEdge, type WorkflowExecution,
  type WorkflowNode, type WorkflowNodeConfig, type WorkflowNodeType, type WorkflowRecord, type WorkflowVersion,
} from "@/lib/workflow-types";
import { WorkflowExecutionViewer, workflowModuleLabel } from "@/components/workflow-context";
import { useToastSignal } from "@/components/common/toast-provider";

const TYPE_ICONS: Record<WorkflowNodeType, LucideIcon> = {
  start: Clock3, end: Square, user_action: User, department: Building2, approval: ShieldCheck,
  rejection: XCircle, condition: GitBranch, branch: Split, parallel: Layers, merge: GitMerge,
  wait_delay: Clock3, notification: Bell, email: Mail, document_upload: Upload,
  document_verification: FileCheck, api_integration: Plug, ai_action: Sparkles,
  data_update: Database, assignment: UserPlus, escalation: TrendingUp,
};

const NODE_W = 112;
const NODE_H = 96;
const MODULE_OPTIONS = [
  { value: "exit", label: "Employee Exit" },
  { value: "department_request", label: "Department Requests" },
  { value: "hr_task", label: "HR Tasks" },
  { value: "general", label: "General" },
];
const MODULE_BADGE: Record<string, string> = {
  exit: "bg-rose-50 text-rose-700 border-rose-200",
  department_request: "bg-blue-50 text-blue-700 border-blue-200",
  hr_task: "bg-violet-50 text-violet-700 border-violet-200",
  general: "bg-slate-50 text-slate-600 border-slate-200",
};
const STATUS_BADGE: Record<string, string> = {
  completed: "text-emerald-700", failed: "text-rose-700", waiting: "text-amber-700", running: "text-blue-700", cancelled: "text-slate-500",
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || "Request failed.");
  return data as T;
}

export function WorkflowBuilder({ onToast }: { onToast: (message: string) => void }) {
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useToastSignal(error, "error", () => setError(""));
  const [query, setQuery] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [activeId, setActiveId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", module: "general", department_code: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api<{ workflows: WorkflowRecord[] }>("/api/workflows");
      setWorkflows(data.workflows);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Workflows could not be loaded.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createWorkflow() {
    if (!form.name.trim()) { setError("Enter a workflow name."); return; }
    setCreating(true); setError("");
    try {
      const result = await api<{ id: string }>("/api/workflows", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setCreateOpen(false); setForm({ name: "", module: "general", department_code: "" });
      onToast("Workflow created as a draft.");
      await load();
      setActiveId(result.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The workflow could not be created.");
    } finally { setCreating(false); }
  }

  if (activeId) {
    return <WorkflowEditor workflowId={activeId} onBack={() => { setActiveId(""); void load(); }} onToast={onToast} />;
  }

  const filtered = workflows.filter((item) => (moduleFilter === "all" || item.module === moduleFilter)
    && `${item.name} ${item.description} ${item.module} ${item.department_code}`.toLowerCase().includes(query.toLowerCase()));
  const departments = Array.from(new Set(workflows.map((item) => item.department_code).filter(Boolean)));

  return <div className="space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#E21521]">DSA Super Admin · Central workflow engine</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Workflow Builder</h1>
        <p className="mt-1 text-[11px] text-slate-500">Build, test and publish node-based workflows. Drafts save to the database. Published versions run through the workflow engine.</p>
      </div>
      <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary h-9"><Plus size={14} />New workflow</button>
    </header>

    <div className="grid gap-2 sm:grid-cols-4">
      <div className="surface p-3"><span className="text-[9px] uppercase tracking-wide text-slate-400">Workflows</span><b className="mt-1 block text-lg">{workflows.length}</b></div>
      <div className="surface p-3"><span className="text-[9px] uppercase tracking-wide text-slate-400">Published</span><b className="mt-1 block text-lg text-emerald-700">{workflows.filter((item) => item.status === "published").length}</b></div>
      <div className="surface p-3"><span className="text-[9px] uppercase tracking-wide text-slate-400">Active</span><b className="mt-1 block text-lg text-blue-700">{workflows.filter((item) => item.is_active).length}</b></div>
      <div className="surface p-3"><span className="text-[9px] uppercase tracking-wide text-slate-400">Pending approvals</span><b className="mt-1 block text-lg text-amber-700">{workflows.reduce((sum, item) => sum + (item.waiting_count || 0), 0)}</b></div>
    </div>

    <section className="surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setModuleFilter("all")} className={`border px-2 py-1 text-[10px] ${moduleFilter === "all" ? "border-[#E21521] bg-rose-50 text-[#b81720]" : "border-slate-200 text-slate-600"}`}>All</button>
          {MODULE_OPTIONS.map((item) => <button key={item.value} type="button" onClick={() => setModuleFilter(item.value)} className={`border px-2 py-1 text-[10px] ${moduleFilter === item.value ? "border-[#E21521] bg-rose-50 text-[#b81720]" : "border-slate-200 text-slate-600"}`}>{item.label}</button>)}
        </div>
        <label className="relative"><Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" /><input className="field h-8 w-[230px] pl-8 text-[10px]" placeholder="Search workflows" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[11px]">
          <thead><tr className="border-b bg-slate-50/70 text-[9px] uppercase tracking-wide text-slate-400"><th className="px-4 py-2.5 font-medium">Workflow</th><th className="px-3 py-2.5 font-medium">Module</th><th className="px-3 py-2.5 font-medium">Department</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-3 py-2.5 font-medium">Version</th><th className="px-3 py-2.5 font-medium">Runs</th><th className="px-3 py-2.5 font-medium">Updated</th><th className="px-3 py-2.5" /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((item) => <tr key={item.id} className="hover:bg-slate-50/70">
              <td className="px-4 py-3"><b className="block text-slate-800">{item.name}</b><small className="mt-0.5 line-clamp-1 block max-w-md text-[9px] text-slate-500">{item.description}</small></td>
              <td className="px-3 py-3"><span className={`border px-1.5 py-0.5 text-[9px] ${MODULE_BADGE[item.module] || MODULE_BADGE.general}`}>{workflowModuleLabel(item.module)}</span></td>
              <td className="px-3 py-3 text-slate-600">{departments.includes(item.department_code) ? item.department_code || "All" : item.department_code || "All"}</td>
              <td className="px-3 py-3"><div className="flex flex-wrap items-center gap-1.5"><span className={`px-1.5 py-0.5 text-[9px] ${item.status === "published" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{item.status}</span>{item.is_active && <span className="bg-blue-50 px-1.5 py-0.5 text-[9px] text-blue-700">active</span>}</div></td>
              <td className="px-3 py-3 text-slate-600">{item.active_version ? `v${item.active_version}` : "—"}</td>
              <td className="px-3 py-3 text-slate-600">{item.execution_count ?? 0}{(item.failed_count || 0) > 0 && <span className="ml-1 text-rose-600">· {item.failed_count} failed</span>}</td>
              <td className="px-3 py-3 text-[10px] text-slate-500">{item.updated_at ? new Date(item.updated_at).toLocaleString() : "—"}</td>
              <td className="px-3 py-3 text-right"><button type="button" onClick={() => setActiveId(item.id)} className="btn-secondary h-7 text-[10px]">Open builder</button></td>
            </tr>)}
            {!filtered.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">{loading ? "Loading workflows…" : "No workflows match this filter."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    {createOpen && <div className="anim-backdrop-in fixed inset-0 z-[80] grid place-items-center bg-slate-950/40 p-4 backdrop-blur-[2px]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false); }}>
      <div role="dialog" aria-modal="true" className="surface anim-modal-in w-full max-w-md overflow-hidden shadow-2xl"><div className="h-[2px] w-full bg-[#E21521]"/><div className="p-5">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-semibold">Create workflow</h2><button type="button" onClick={() => setCreateOpen(false)}><X size={16} /></button></div>
        <label className="field-label">Workflow name<input autoFocus className="field mt-1" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Leave approval" /></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field-label">Module<select className="field mt-1" value={form.module} onChange={(event) => setForm({ ...form, module: event.target.value })}>{MODULE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="field-label">Department code<input className="field mt-1" value={form.department_code} onChange={(event) => setForm({ ...form, department_code: event.target.value.toUpperCase() })} placeholder="e.g. HRA, FIN, DSA" /></label>
        </div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)}>Cancel</button><button type="button" className="btn-primary" disabled={creating} onClick={() => void createWorkflow()}>{creating ? <LoaderCircle size={13} className="animate-spin" /> : <Plus size={13} />}Create draft</button></div>
      </div></div>
    </div>}
  </div>;
}

export function WorkflowBuilderEditor({ onToast }: { onToast: (message: string) => void }) {
  return <WorkflowBuilder onToast={onToast} />;
}

function NodeInspector({ node, nodes, onUpdate, onConfig, onPermissions, onConnect, onDelete }: {
  node: WorkflowNode; nodes: WorkflowNode[];
  onUpdate: (patch: Partial<WorkflowNode>) => void;
  onConfig: (patch: Partial<WorkflowNodeConfig>) => void;
  onPermissions: (patch: { roles?: string; departments?: string }) => void;
  onConnect: (targetId: string) => void;
  onDelete: () => void;
}) {
  const [target, setTarget] = useState("");
  const humanTypes = ["user_action", "department", "approval", "rejection", "document_upload", "document_verification", "assignment"];
  const isHuman = humanTypes.includes(node.type);
  const config = node.config;
  return <div className="space-y-3">
    <div className="flex items-center justify-between"><h3 className="text-[11px] font-semibold text-slate-800">Node settings</h3><span className="text-[8px] uppercase tracking-wide text-slate-400">{nodeTypeLabel(node.type)}</span></div>
    <label className="field-label !mb-0">Step name<input className="field mt-1 h-8 text-[10px]" value={node.title} onChange={(event) => onUpdate({ title: event.target.value })} /></label>
    <label className="field-label !mb-0">Node type<select className="field mt-1 h-8 text-[10px]" value={node.type} onChange={(event) => onUpdate({ type: event.target.value as WorkflowNodeType })}>{NODE_TYPES.map((item) => <option key={item.type} value={item.type}>{item.label}</option>)}</select></label>
    <label className="field-label !mb-0">Description<textarea className="field mt-1 h-14 resize-none py-1.5 text-[9px]" value={node.description} onChange={(event) => onUpdate({ description: event.target.value })} /></label>

    {isHuman && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Responsibility</p>
      <label className="field-label !mb-0">{node.type === "assignment" ? "Assign to user / team" : "Responsible owner"}<input className="field mt-1 h-8 text-[10px]" value={(node.type === "assignment" ? config.targetUser : config.owner) || ""} onChange={(event) => onConfig(node.type === "assignment" ? { targetUser: event.target.value, owner: event.target.value } : { owner: event.target.value })} placeholder="e.g. HR Admin" /></label>
      {node.type !== "assignment" && <label className="field-label !mb-0">Department<input className="field mt-1 h-8 text-[10px]" value={config.department || ""} onChange={(event) => onConfig({ department: event.target.value })} placeholder="e.g. Finance" /></label>}
      <label className="field-label !mb-0">Role<input className="field mt-1 h-8 text-[10px]" value={config.role || ""} onChange={(event) => onConfig({ role: event.target.value })} placeholder="e.g. department_head" /></label>
      {node.type === "approval" && <label className="field-label !mb-0">Approval stage<input className="field mt-1 h-8 text-[10px]" value={config.approvalStage || ""} onChange={(event) => onConfig({ approvalStage: event.target.value })} placeholder="e.g. Final approval" /></label>}
      {(node.type === "document_upload" || node.type === "document_verification") && <>
        <label className="field-label !mb-0">Document type<input className="field mt-1 h-8 text-[10px]" value={config.documentType || ""} onChange={(event) => onConfig({ documentType: event.target.value })} placeholder="e.g. Signed handover form" /></label>
        <label className="flex items-center gap-2 text-[9px] text-slate-600"><input type="checkbox" checked={config.required !== false} onChange={(event) => onConfig({ required: event.target.checked })} className="accent-[#E21521]" />Document is required</label>
      </>}
      <label className="field-label !mb-0">Stage key (progress mapping)<input className="field mt-1 h-8 text-[10px]" value={config.stageKey || ""} onChange={(event) => onConfig({ stageKey: event.target.value })} placeholder="e.g. hrver, mgr, it, store, fin, hr, ap" /></label>
    </div>}

    {node.type === "condition" && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Condition</p>
      <label className="field-label !mb-0">Field<input className="field mt-1 h-8 text-[10px]" value={config.field || ""} onChange={(event) => onConfig({ field: event.target.value })} placeholder="e.g. amount or priority" /></label>
      <label className="field-label !mb-0">Operator<select className="field mt-1 h-8 text-[10px]" value={config.operator || "equals"} onChange={(event) => onConfig({ operator: event.target.value as WorkflowNodeConfig["operator"] })}><option value="equals">equals</option><option value="not_equals">not equals</option><option value="contains">contains</option><option value="greater_than">greater than</option><option value="less_than">less than</option><option value="exists">exists</option></select></label>
      <label className="field-label !mb-0">Value<input className="field mt-1 h-8 text-[10px]" value={config.value || ""} onChange={(event) => onConfig({ value: event.target.value })} placeholder="e.g. high" /></label>
      <p className="text-[9px] text-slate-400">Connect “Yes” / “No” branches. Matching edge labels route the flow.</p>
    </div>}

    {node.type === "branch" && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Branch routing</p>
      <label className="field-label !mb-0">Field<input className="field mt-1 h-8 text-[10px]" value={config.field || ""} onChange={(event) => onConfig({ field: event.target.value })} placeholder="e.g. department" /></label>
      <label className="field-label !mb-0">Default value<input className="field mt-1 h-8 text-[10px]" value={config.value || ""} onChange={(event) => onConfig({ value: event.target.value })} placeholder="Matched edge label" /></label>
      <p className="text-[9px] text-slate-400">Label outgoing connections with the expected values, plus an “else” connection.</p>
    </div>}

    {node.type === "wait_delay" && <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2">
      <label className="field-label !mb-0">Wait amount<input type="number" min={1} className="field mt-1 h-8 text-[10px]" value={config.waitAmount ?? 1} onChange={(event) => onConfig({ waitAmount: Number(event.target.value) })} /></label>
      <label className="field-label !mb-0">Unit<select className="field mt-1 h-8 text-[10px]" value={config.waitUnit || "hours"} onChange={(event) => onConfig({ waitUnit: event.target.value as WorkflowNodeConfig["waitUnit"] })}><option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option></select></label>
    </div>}

    {(node.type === "notification" || node.type === "email") && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Message</p>
      <label className="field-label !mb-0">Recipients<input className="field mt-1 h-8 text-[10px]" value={config.recipients || ""} onChange={(event) => onConfig({ recipients: event.target.value })} placeholder="e.g. requester, HR Admin" /></label>
      <label className="field-label !mb-0">Subject / title<input className="field mt-1 h-8 text-[10px]" value={config.subject || ""} onChange={(event) => onConfig({ subject: event.target.value })} /></label>
      <label className="field-label !mb-0">Template key<input className="field mt-1 h-8 text-[10px]" value={config.template || ""} onChange={(event) => onConfig({ template: event.target.value })} placeholder="e.g. case_completed" /></label>
    </div>}

    {node.type === "api_integration" && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Integration</p>
      <label className="field-label !mb-0">Integration key<input className="field mt-1 h-8 text-[10px]" value={config.integrationKey || ""} onChange={(event) => onConfig({ integrationKey: event.target.value })} placeholder="e.g. odoo / sharepoint" /></label>
      <label className="field-label !mb-0">Endpoint URL<input className="field mt-1 h-8 text-[10px]" value={config.endpoint || ""} onChange={(event) => onConfig({ endpoint: event.target.value })} placeholder="https://…" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="field-label !mb-0">Method<select className="field mt-1 h-8 text-[10px]" value={config.method || "POST"} onChange={(event) => onConfig({ method: event.target.value as WorkflowNodeConfig["method"] })}><option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option></select></label>
        <label className="field-label !mb-0">Retries<input type="number" min={0} className="field mt-1 h-8 text-[10px]" value={config.retries ?? 0} onChange={(event) => onConfig({ retries: Number(event.target.value) })} /></label>
      </div>
      <label className="field-label !mb-0">Timeout (hours)<input type="number" min={1} className="field mt-1 h-8 text-[10px]" value={config.timeoutHours ?? 1} onChange={(event) => onConfig({ timeoutHours: Number(event.target.value) })} /></label>
      <label className="flex items-center gap-2 text-[9px] text-slate-600"><input type="checkbox" checked={Boolean(config.simulateFailure)} onChange={(event) => onConfig({ simulateFailure: event.target.checked })} className="accent-[#E21521]" />Simulate failure (tests retry and error handling)</label>
    </div>}

    {node.type === "ai_action" && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">AI step</p>
      <label className="field-label !mb-0">Prompt<textarea className="field mt-1 h-20 py-1.5 text-[9px]" value={config.prompt || ""} onChange={(event) => onConfig({ prompt: event.target.value })} placeholder="What should the AI do with the record?" /></label>
      <label className="field-label !mb-0">Model<input className="field mt-1 h-8 text-[10px]" value={config.model || ""} onChange={(event) => onConfig({ model: event.target.value })} placeholder="gemini-2.5-flash" /></label>
    </div>}

    {node.type === "data_update" && <div className="space-y-2 border-t border-slate-200 pt-2">
      <label className="field-label !mb-0">Fields to update<input className="field mt-1 h-8 text-[10px]" value={config.fields || ""} onChange={(event) => onConfig({ fields: event.target.value })} placeholder="e.g. status=completed" /></label>
    </div>}

    {node.type === "escalation" && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Escalation</p>
      <label className="field-label !mb-0">Escalate after (hours)<input type="number" min={1} className="field mt-1 h-8 text-[10px]" value={config.escalateAfterHours ?? 24} onChange={(event) => onConfig({ escalateAfterHours: Number(event.target.value) })} /></label>
      <label className="field-label !mb-0">Escalate to<input className="field mt-1 h-8 text-[10px]" value={config.escalateTo || ""} onChange={(event) => onConfig({ escalateTo: event.target.value })} placeholder="e.g. Department Head" /></label>
      <label className="field-label !mb-0">Responsible owner<input className="field mt-1 h-8 text-[10px]" value={config.owner || ""} onChange={(event) => onConfig({ owner: event.target.value })} /></label>
    </div>}

    {isHuman && <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Workflow permissions</p>
      <label className="field-label !mb-0">Allowed roles<input className="field mt-1 h-8 text-[10px]" value={config.permissions?.roles || ""} onChange={(event) => onPermissions({ roles: event.target.value })} placeholder="e.g. hr_admin, department_head" /></label>
      <label className="field-label !mb-0">Allowed departments<input className="field mt-1 h-8 text-[10px]" value={config.permissions?.departments || ""} onChange={(event) => onPermissions({ departments: event.target.value })} placeholder="e.g. HRA, FIN" /></label>
    </div>}

    <div className="space-y-2 border-t border-slate-200 pt-2">
      <p className="text-[9px] font-semibold text-slate-700">Connect this step to</p>
      <div className="flex gap-1.5">
        <select className="field h-8 text-[9px]" value={target} onChange={(event) => setTarget(event.target.value)}><option value="">Choose next node</option>{nodes.filter((item) => item.id !== node.id).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
        <button type="button" disabled={!target} onClick={() => { onConnect(target); setTarget(""); }} className="btn-secondary h-8 shrink-0 text-[9px]"><GitBranch size={12} />Connect</button>
      </div>
      <p className="text-[9px] text-slate-400">Or use the round handle on the node and click the target node.</p>
    </div>
    <button type="button" onClick={onDelete} className="btn-secondary h-8 w-full text-[10px] text-rose-700"><Trash2 size={12} />Delete node</button>
  </div>;
}

function WorkflowEditor({ workflowId, onBack, onToast }: { workflowId: string; onBack: () => void; onToast: (message: string) => void }) {
  const [workflow, setWorkflow] = useState<WorkflowRecord | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [module, setModule] = useState("general");
  const [departmentCode, setDepartmentCode] = useState("");
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [edges, setEdges] = useState<WorkflowEdge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [selectedEdgeId, setSelectedEdgeId] = useState("");
  const [connectingFrom, setConnectingFrom] = useState("");
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [executions, setExecutions] = useState<WorkflowExecution[]>([]);
  const [versions, setVersions] = useState<WorkflowVersion[]>([]);
  const [activeExecutionId, setActiveExecutionId] = useState("");
  const [panel, setPanel] = useState<"validation" | "executions" | "versions">("validation");
  const [testContext, setTestContext] = useState("{}");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useToastSignal(error, "error", () => setError(""));
  const [publishOpen, setPublishOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{ kind: "delete-workflow" } | { kind: "restore-version"; version: WorkflowVersion } | null>(null);
  const [publishNote, setPublishNote] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 40, y: 20 });
  const canvasRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; nodeX: number; nodeY: number } | null>(null);
  const panRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const loadWorkflow = useCallback(async () => {
    setError("");
    try {
      const data = await api<{ workflow: WorkflowRecord; versions: WorkflowVersion[]; executions: WorkflowExecution[] }>(`/api/workflows/${workflowId}`);
      setWorkflow(data.workflow);
      setName(data.workflow.name);
      setDescription(data.workflow.description || "");
      setModule(data.workflow.module);
      setDepartmentCode(data.workflow.department_code || "");
      setNodes(data.workflow.definition.nodes);
      setEdges(data.workflow.definition.edges);
      setVersions(data.versions || []);
      setExecutions(data.executions || []);
      setActiveExecutionId(data.executions?.[0]?.id || "");
      setIssues(validateWorkflow(data.workflow.definition));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The workflow could not be loaded.");
    }
  }, [workflowId]);

  useEffect(() => { void loadWorkflow(); }, [loadWorkflow]);

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) || null;
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId) || null;
  const activeExecution = executions.find((item) => item.id === activeExecutionId) || null;
  const nodeStates = activeExecution?.node_states || {};

  const world = useMemo(() => {
    const maxX = Math.max(1200, ...nodes.map((node) => node.x + NODE_W + 120));
    const maxY = Math.max(700, ...nodes.map((node) => node.y + NODE_H + 120));
    return { width: maxX, height: maxY };
  }, [nodes]);

  const definition = useMemo<WorkflowDefinition>(() => ({ nodes, edges }), [nodes, edges]);

  function clearSelection() { setSelectedNodeId(""); setSelectedEdgeId(""); }

  function updateNode(id: string, patch: Partial<WorkflowNode>) {
    setNodes((current) => current.map((node) => node.id === id ? { ...node, ...patch } : node));
  }
  function updateConfig(id: string, patch: Partial<WorkflowNodeConfig>) {
    setNodes((current) => current.map((node) => node.id === id ? { ...node, config: { ...node.config, ...patch } } : node));
  }
  function updatePermissions(id: string, patch: { roles?: string; departments?: string }) {
    setNodes((current) => current.map((node) => node.id === id ? { ...node, config: { ...node.config, permissions: { ...(node.config.permissions || {}), ...patch } } } : node));
  }

  function addNode(type: WorkflowNodeType) {
    const definitionType = NODE_TYPE_MAP[type];
    const id = `${type}-${Date.now().toString(36)}`;
    const node: WorkflowNode = {
      id, type,
      title: definitionType.label,
      description: definitionType.description,
      x: Math.round(-pan.x / zoom + 120 + (nodes.length % 5) * 36),
      y: Math.round(-pan.y / zoom + 120 + (nodes.length % 5) * 28),
      config: { ...definitionType.defaultConfig, permissions: definitionType.defaultConfig.permissions ? { ...definitionType.defaultConfig.permissions } : undefined },
    };
    setNodes((current) => [...current, node]);
    clearSelection();
    setSelectedNodeId(id);
    onToast(`${definitionType.label} node added. Connect it to the flow.`);
  }

  function removeNode(id: string) {
    const node = nodes.find((item) => item.id === id);
    if (!node) return;
    setNodes((current) => current.filter((item) => item.id !== id));
    setEdges((current) => current.filter((edge) => edge.source !== id && edge.target !== id));
    if (connectingFrom === id) setConnectingFrom("");
    clearSelection();
    onToast(`${node.title} node removed.`);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if ((event.key !== "Delete" && event.key !== "Backspace") || target?.closest("input,textarea,select,[contenteditable='true']")) return;
      if (selectedNodeId) { event.preventDefault(); removeNode(selectedNodeId); }
      else if (selectedEdgeId) { event.preventDefault(); setEdges((current) => current.filter((edge) => edge.id !== selectedEdgeId)); clearSelection(); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedNodeId, selectedEdgeId, nodes, edges]);

  function connect(sourceId: string, targetId: string) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    if (edges.some((edge) => edge.source === sourceId && edge.target === targetId)) { onToast("These nodes are already connected."); return; }
    const edge: WorkflowEdge = { id: `edge-${Date.now().toString(36)}`, source: sourceId, target: targetId, label: "Next" };
    setEdges((current) => [...current, edge]);
    setConnectingFrom("");
    clearSelection();
    setSelectedEdgeId(edge.id);
    onToast("Nodes connected. Edit the connection label or condition in the panel.");
  }

  function handleCanvasPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("button,input,select,textarea")) return;
    const nodeElement = target.closest<HTMLElement>("[data-node-id]");
    if (nodeElement) {
      const id = nodeElement.dataset.nodeId!;
      const node = nodes.find((item) => item.id === id);
      if (!node) return;
      event.preventDefault();
      canvasRef.current?.setPointerCapture(event.pointerId);
      dragRef.current = { id, startX: event.clientX, startY: event.clientY, nodeX: node.x, nodeY: node.y };
      if (connectingFrom && connectingFrom !== id) connect(connectingFrom, id);
      else { setSelectedNodeId(id); setSelectedEdgeId(""); }
      return;
    }
    event.preventDefault();
    canvasRef.current?.setPointerCapture(event.pointerId);
    panRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
  }
  function handleCanvasPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current) {
      const drag = dragRef.current;
      const dx = (event.clientX - drag.startX) / zoom;
      const dy = (event.clientY - drag.startY) / zoom;
      setNodes((current) => current.map((node) => node.id === drag.id ? { ...node, x: Math.max(0, Math.round(drag.nodeX + dx)), y: Math.max(0, Math.round(drag.nodeY + dy)) } : node));
    } else if (panRef.current) {
      const current = panRef.current;
      setPan({ x: current.panX + event.clientX - current.x, y: current.panY + event.clientY - current.y });
    }
  }
  function stopCanvasPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (canvasRef.current?.hasPointerCapture(event.pointerId)) canvasRef.current.releasePointerCapture(event.pointerId);
    dragRef.current = null; panRef.current = null;
  }

  function zoomAt(nextZoom: number, clientX?: number, clientY?: number) {
    const canvas = canvasRef.current;
    if (!canvas) { setZoom(nextZoom); return; }
    const rect = canvas.getBoundingClientRect();
    const pointX = clientX === undefined ? rect.width / 2 : clientX - rect.left;
    const pointY = clientY === undefined ? rect.height / 2 : clientY - rect.top;
    const ratio = nextZoom / zoom;
    setPan((current) => ({
      x: pointX - (pointX - current.x) * ratio,
      y: pointY - (pointY - current.y) * ratio,
    }));
    setZoom(nextZoom);
  }

  function fitCanvas() {
    const canvas = canvasRef.current;
    if (!canvas || !nodes.length) { setZoom(1); setPan({ x: 40, y: 20 }); return; }
    const left = Math.min(...nodes.map((node) => node.x));
    const top = Math.min(...nodes.map((node) => node.y));
    const right = Math.max(...nodes.map((node) => node.x + NODE_W));
    const bottom = Math.max(...nodes.map((node) => node.y + NODE_H + 58));
    const width = Math.max(1, right - left);
    const height = Math.max(1, bottom - top);
    const padding = 84;
    const nextZoom = Math.max(0.35, Math.min(1.6, (canvas.clientWidth - padding * 2) / width, (canvas.clientHeight - padding * 2) / height));
    setZoom(nextZoom);
    setPan({
      x: (canvas.clientWidth - width * nextZoom) / 2 - left * nextZoom,
      y: (canvas.clientHeight - height * nextZoom) / 2 - top * nextZoom,
    });
  }

  async function saveDraft() {
    setBusy("save"); setError("");
    try {
      const data = await api<{ workflow: WorkflowRecord }>(`/api/workflows/${workflowId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, module, department_code: departmentCode, definition }),
      });
      setWorkflow(data.workflow);
      setIssues(validateWorkflow(data.workflow.definition));
      onToast("Workflow draft saved to the database.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Draft could not be saved."); }
    finally { setBusy(""); }
  }

  async function runTest() {
    const found = validateWorkflow(definition);
    setIssues(found);
    setPanel("validation");
    const blocking = found.filter((issue) => issue.level === "error");
    if (blocking.length) { onToast("Fix validation errors before testing."); return; }
    let parsed: Record<string, unknown> = {};
    try { parsed = JSON.parse(testContext || "{}"); } catch { setError("Test context must be valid JSON."); return; }
    setBusy("test"); setError("");
    try {
      await saveDraft();
      const data = await api<{ execution: WorkflowExecution }>(`/api/workflows/${workflowId}/test`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context: parsed }),
      });
      setExecutions((current) => [data.execution, ...current]);
      setActiveExecutionId(data.execution.id);
      setPanel("executions");
      onToast(data.execution.status === "completed" ? "Test run completed." : data.execution.status === "failed" ? `Test failed: ${data.execution.error}` : `Test stopped: ${data.execution.status}`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Test run could not start."); }
    finally { setBusy(""); }
  }

  async function publish() {
    setBusy("publish"); setError("");
    try {
      await saveDraft();
      const data = await api<{ version: number }>(`/api/workflows/${workflowId}/publish`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changeNote: publishNote }),
      });
      setPublishOpen(false); setPublishNote("");
      await loadWorkflow();
      onToast(`Workflow published as version ${data.version}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Workflow could not be published."); }
    finally { setBusy(""); }
  }

  async function toggleActive() {
    if (!workflow) return;
    setBusy("active"); setError("");
    try {
      await api(`/api/workflows/${workflowId}/activate`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !workflow.is_active }),
      });
      await loadWorkflow();
      onToast(workflow.is_active ? "Workflow deactivated." : "Workflow activated.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Activation state could not be changed."); }
    finally { setBusy(""); }
  }

  async function deleteWorkflow() {
    setBusy("delete");
    try {
      await api(`/api/workflows/${workflowId}`, { method: "DELETE" });
      onToast("Workflow deleted.");
      onBack();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Workflow could not be deleted."); }
    finally { setBusy(""); }
  }

  async function refreshExecutions() {
    try {
      const data = await api<{ executions: WorkflowExecution[] }>(`/api/workflows/${workflowId}/executions`);
      setExecutions(data.executions);
    } catch { /* keep current executions */ }
  }

  async function executionAction(executionId: string, action: "approve" | "reject") {
    setBusy("action"); setError("");
    try {
      await api(`/api/workflows/executions/${executionId}/action`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      });
      await refreshExecutions();
      onToast(action === "approve" ? "Stage approved." : "Stage rejected.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Action failed."); }
    finally { setBusy(""); }
  }

  async function openPanel(next: "validation" | "executions" | "versions") {
    setPanel(next);
    if (next === "versions") {
      try { const data = await api<{ versions: WorkflowVersion[] }>(`/api/workflows/${workflowId}/versions`); setVersions(data.versions); } catch { /* ignore */ }
    }
    if (next === "executions") await refreshExecutions();
  }

  function restoreVersion(version: WorkflowVersion) {
    setConfirmation({ kind: "restore-version", version });
  }

  function applyVersion(version: WorkflowVersion) {
    setNodes(version.definition.nodes);
    setEdges(version.definition.edges);
    clearSelection();
    setIssues(validateWorkflow(version.definition));
    onToast(`Version ${version.version} loaded into the editor.`);
  }

  function downloadDiagram() {
    const escape = (value: string) => value.replace(/[<>&"']/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[char] || char));
    const paths = edges.map((edge) => {
      const from = nodes.find((node) => node.id === edge.source); const to = nodes.find((node) => node.id === edge.target);
      if (!from || !to) return "";
      const x1 = from.x + NODE_W - 8; const y1 = from.y + NODE_H / 2; const x2 = to.x + 8; const y2 = to.y + NODE_H / 2;
      return `<path d="M${x1} ${y1} C${x1 + 40} ${y1},${x2 - 40} ${y2},${x2} ${y2}" fill="none" stroke="#94a3b8" stroke-width="2" marker-end="url(#arrow)"/><text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-size="11" fill="#64748b">${escape(edge.label || "")}</text>`;
    }).join("");
    const cards = nodes.map((node) => `<g><rect x="${node.x + 8}" y="${node.y}" width="96" height="96" rx="14" fill="#f3f4f6" stroke="#e5e7eb"/><text x="${node.x + NODE_W / 2}" y="${node.y + 124}" text-anchor="middle" font-size="13" font-weight="600" fill="#1f2937">${escape(node.title)}</text><text x="${node.x + NODE_W / 2}" y="${node.y + 141}" text-anchor="middle" font-size="10" fill="#64748b">${escape(node.config.owner || node.config.role || node.config.department || "")}</text></g>`).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${world.width}" height="${world.height}" viewBox="0 0 ${world.width} ${world.height}"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#94a3b8"/></marker></defs><rect width="100%" height="100%" fill="#f8fafc"/><text x="24" y="30" font-family="Arial" font-size="18" font-weight="700" fill="#0f172a">${escape(name || "Workflow")}</text>${paths}${cards}</svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${(name || "workflow").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.svg`; anchor.click(); URL.revokeObjectURL(url);
  }

  function autoArrange() {
    setNodes(autoLayout(nodes, edges));
    setPan({ x: 40, y: 20 });
    onToast("Nodes arranged by flow level.");
  }

  if (!workflow) {
    return <div className="flex min-h-[400px] items-center justify-center text-xs text-slate-500">{error ? "Workflow could not be opened." : "Loading workflow…"}<button type="button" className="ml-2 text-[#E21521] underline" onClick={onBack}>Back</button></div>;
  }

  const errors = issues.filter((issue) => issue.level === "error");
  const warnings = issues.filter((issue) => issue.level === "warning");

  return <div className="flex min-h-[calc(100vh-140px)] flex-col gap-3">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-[#E21521]"><ArrowLeft size={12} />Workflow library</button>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Workflow name" className="field h-9 w-[min(320px,70vw)] text-sm font-semibold" value={name} onChange={(event) => setName(event.target.value)} />
          <span className={`px-2 py-1 text-[9px] font-semibold ${workflow.status === "published" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{workflow.status === "published" ? `Published · v${workflow.active_version || 1}` : "Draft"}</span>
          <span className={`px-2 py-1 text-[9px] font-medium ${workflow.is_active ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>{workflow.is_active ? "Active" : "Inactive"}</span>
        </div>
        <p className="mt-1 text-[10px] text-slate-500">{workflowModuleLabel(module)}{departmentCode ? ` · ${departmentCode}` : ""} · {nodes.length} nodes · {edges.length} connections{workflow.published_at ? ` · Last published ${new Date(workflow.published_at).toLocaleString()}` : ""}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => void openPanel("versions")} className="btn-secondary h-8 text-[10px]"><History size={13} />Versions <span className="text-slate-400">{versions.length || ""}</span></button>
        <button type="button" onClick={downloadDiagram} className="btn-secondary h-8 text-[10px]"><Download size={13} />Diagram</button>
        <button type="button" onClick={() => setConfirmation({ kind: "delete-workflow" })} disabled={busy === "delete"} className="btn-secondary h-8 text-[10px] text-rose-700"><Trash2 size={13} />Delete workflow</button>
        <button type="button" onClick={() => void saveDraft()} disabled={busy === "save"} className="btn-secondary h-8 text-[10px]">{busy === "save" ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}Save draft</button>
        <button type="button" onClick={() => void runTest()} disabled={busy === "test"} className="btn-secondary h-8 text-[10px]">{busy === "test" ? <LoaderCircle size={13} className="animate-spin" /> : <Play size={13} />}Test run</button>
        <button type="button" onClick={() => { if (errors.length > 0) { setError(`${errors.length} validation error(s) must be fixed before publishing: ${errors[0].message}`); setPanel("validation"); return; } setPublishOpen(true); }} className="btn-primary h-8 text-[10px]"><Send size={13} />Publish</button>
        {workflow.status === "published" && <button type="button" onClick={() => void toggleActive()} disabled={busy === "active"} className="btn-secondary h-8 text-[10px]">{workflow.is_active ? "Deactivate" : "Activate"}</button>}
      </div>
    </div>

    <div ref={editorRef} className="surface flex min-h-[640px] flex-1 flex-col overflow-hidden">
      <div className="grid min-h-0 flex-1 lg:grid-cols-[210px_minmax(0,1fr)_300px]">
        <aside className="max-h-[300px] overflow-y-auto border-b border-slate-200 bg-slate-50/60 p-2.5 lg:max-h-none lg:border-b-0 lg:border-r">
          <h3 className="px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Node library</h3>
          <p className="mt-1 px-1 text-[9px] text-slate-400">Click a node to add it. Drag nodes on the canvas.</p>
          <div className="mt-2 space-y-3">
            {NODE_GROUPS.map((group) => <div key={group}>
              <h4 className="px-1 pb-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">{group}</h4>
              <div className="grid grid-cols-2 gap-1 lg:grid-cols-1">
                {NODE_TYPES.filter((item) => item.group === group).map((item) => {
                  const Icon = TYPE_ICONS[item.type];
                  return <button key={item.type} type="button" onClick={() => addNode(item.type)} title={item.description} className="flex items-center gap-1.5 border border-slate-200 bg-white px-2 py-1.5 text-left text-[9px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900">
                    <Icon size={12} className="shrink-0 text-slate-500" /><span className="truncate">{item.label}</span>
                  </button>;
                })}
              </div>
            </div>)}
          </div>
        </aside>

        <div className="relative min-h-[480px]">
          <div className="absolute left-2 top-2 z-20 flex items-center gap-1">
            <button type="button" title="Zoom out" onClick={() => zoomAt(Math.max(0.35, zoom / 1.12))} className="grid h-7 w-7 place-items-center border border-slate-200 bg-white text-slate-600"><span className="text-xs">−</span></button>
            <span className="border border-slate-200 bg-white px-1.5 py-1 text-[9px] text-slate-500">{Math.round(zoom * 100)}%</span>
            <button type="button" title="Zoom in" onClick={() => zoomAt(Math.min(1.8, zoom * 1.12))} className="grid h-7 w-7 place-items-center border border-slate-200 bg-white text-slate-600"><Plus size={12} /></button>
            <button type="button" title="Fit workflow to canvas" onClick={fitCanvas} className="grid h-7 w-7 place-items-center border border-slate-200 bg-white text-slate-600"><RotateCcw size={12} /></button>
            <button type="button" title="Arrange nodes" onClick={autoArrange} className="h-7 border border-slate-200 bg-white px-2 text-[9px] text-slate-600">Arrange</button>
            <button type="button" title="Fullscreen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void editorRef.current?.requestFullscreen(); }} className="grid h-7 w-7 place-items-center border border-slate-200 bg-white text-slate-600"><Maximize2 size={12} /></button>
          </div>
          {connectingFrom && <div className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-2 border border-[#E21521]/30 bg-white px-3 py-1.5 text-[9px] font-medium text-slate-700 shadow"><GitBranch size={12} className="text-[#E21521]" />Click a target node to connect<button type="button" onClick={() => setConnectingFrom("")} className="ml-1 underline">Cancel</button></div>}

          <div ref={canvasRef} className="workflow-canvas relative h-full min-h-[480px] w-full touch-none select-none overflow-hidden"
            onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove} onPointerUp={stopCanvasPointer} onPointerCancel={stopCanvasPointer}
            onWheel={(event) => { event.preventDefault(); const next = Math.max(0.35, Math.min(1.8, zoom * Math.exp(-event.deltaY * 0.0014))); zoomAt(next, event.clientX, event.clientY); }}
            onClick={(event) => { if (event.target === event.currentTarget) { clearSelection(); setConnectingFrom(""); } }}>
            <div className="absolute left-0 top-0" style={{ width: world.width, height: world.height, transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`, transformOrigin: "0 0" }}>
              <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={world.width} height={world.height} aria-label="Workflow connections">
                {edges.map((edge) => {
                  const from = nodes.find((node) => node.id === edge.source); const to = nodes.find((node) => node.id === edge.target);
                  if (!from || !to) return null;
                  const reverse = to.x + NODE_W / 2 < from.x + NODE_W / 2;
                  const x1 = reverse ? from.x + 8 : from.x + NODE_W - 8; const y1 = from.y + NODE_H / 2;
                  const x2 = reverse ? to.x + NODE_W - 8 : to.x + 8; const y2 = to.y + NODE_H / 2;
                  const curve = Math.max(40, Math.abs(x2 - x1) * 0.45);
                  const dir = reverse ? -1 : 1;
                  const path = `M ${x1} ${y1} C ${x1 + dir * curve} ${y1}, ${x2 - dir * curve} ${y2}, ${x2} ${y2}`;
                  const active = selectedEdgeId === edge.id;
                  return <g key={edge.id} className="pointer-events-auto cursor-pointer" onClick={(event) => { event.stopPropagation(); clearSelection(); setSelectedEdgeId(edge.id); }}>
                    <path d={path} fill="none" stroke={active ? "#E21521" : "#d0d0d0"} strokeWidth={active ? "2.6" : "2.4"} />
                    <path d={path} fill="none" stroke="transparent" strokeWidth="16" />
                    {edge.label && edge.label !== "Next" && <g transform={`translate(${(x1 + x2) / 2 - 36},${(y1 + y2) / 2 - 11})`}><rect width="72" height="19" rx="3" fill="#ffffff" stroke={active ? "#E21521" : "#d7dee8"} /><text x="36" y="13" textAnchor="middle" fontSize="9" fill="#64748b">{edge.label.slice(0, 12)}</text></g>}
                  </g>;
                })}
              </svg>
              {nodes.map((node) => {
                const Icon = TYPE_ICONS[node.type];
                const status = nodeStates[node.id]?.status || "idle";
                const active = selectedNodeId === node.id;
                return <article key={node.id} data-node-id={node.id} onClick={(event) => { event.stopPropagation(); if (connectingFrom && connectingFrom !== node.id) connect(connectingFrom, node.id); else { setSelectedNodeId(node.id); setSelectedEdgeId(""); } }}
                  className="absolute cursor-move bg-transparent text-center"
                  style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H + 58 }}>
                  <div className={`relative mx-auto grid h-24 w-24 place-items-center rounded-2xl bg-[#f1f2f3] transition-shadow ${active ? "ring-2 ring-[#E21521] shadow-lg" : "shadow-sm hover:shadow-md"}`}>
                    <Icon size={38} strokeWidth={1.8} className={node.type === "start" ? "text-[#202124]" : node.type === "end" ? "text-teal-700" : node.type === "approval" ? "text-amber-700" : node.type === "condition" || node.type === "branch" ? "text-violet-700" : "text-[#202124]"} />
                    {status !== "idle" && <span className={`absolute -right-2 -top-2 rounded-full px-2 py-0.5 text-[8px] font-semibold text-white ${status === "success" ? "bg-emerald-500" : status === "failed" ? "bg-rose-600" : status === "waiting" ? "bg-amber-500" : status === "running" ? "bg-blue-600" : "bg-slate-500"}`}>{status}</span>}
                    <button type="button" aria-label={`Connect from ${node.title}`} title="Start a connection from this node" onClick={(event) => { event.stopPropagation(); setSelectedNodeId(node.id); setSelectedEdgeId(""); setConnectingFrom((current) => current === node.id ? "" : node.id); }}
                      className={`absolute -right-[7px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-white shadow ${connectingFrom === node.id ? "bg-[#E21521]" : "bg-[#666] hover:bg-[#E21521]"}`} />
                    <span className="absolute -left-[7px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-white bg-[#666] shadow" />
                  </div>
                  <b className="mt-2 block break-words text-[12px] font-medium leading-4 text-[#202124]">{node.title}</b>
                  <span className="mt-0.5 block truncate text-[10px] text-slate-500">{node.config.owner || node.config.role || node.config.department || nodeTypeLabel(node.type)}</span>
                </article>;
              })}
            </div>
            <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-1.5 border border-slate-200 bg-white/90 px-2 py-1 text-[8px] text-slate-500"><MousePointer2 size={10} />Drag node to move · drag canvas to pan · wheel to zoom · use node handles to connect</div>
          </div>
        </div>

        <aside className="max-h-[420px] overflow-y-auto border-t border-slate-200 bg-slate-50/60 p-3 lg:max-h-none lg:border-l lg:border-t-0">
          {selectedNode ? <NodeInspector key={selectedNode.id} node={selectedNode} nodes={nodes} onUpdate={(patch) => updateNode(selectedNode.id, patch)} onConfig={(patch) => updateConfig(selectedNode.id, patch)} onPermissions={(patch) => updatePermissions(selectedNode.id, patch)} onConnect={(target) => connect(selectedNode.id, target)} onDelete={() => removeNode(selectedNode.id)} />
            : selectedEdge ? <div className="space-y-3">
              <div className="flex items-center justify-between"><h3 className="text-[11px] font-semibold text-slate-800">Connection settings</h3><button type="button" onClick={clearSelection}><X size={13} /></button></div>
              <p className="text-[9px] text-slate-500">{nodes.find((item) => item.id === selectedEdge.source)?.title} → {nodes.find((item) => item.id === selectedEdge.target)?.title}</p>
              <label className="field-label !mb-0">Label<input className="field mt-1 h-8 text-[10px]" value={selectedEdge.label} onChange={(event) => setEdges((current) => current.map((edge) => edge.id === selectedEdge.id ? { ...edge, label: event.target.value } : edge))} /></label>
              <label className="field-label !mb-0">Condition (optional)<input className="field mt-1 h-8 text-[10px]" value={selectedEdge.condition || ""} onChange={(event) => setEdges((current) => current.map((edge) => edge.id === selectedEdge.id ? { ...edge, condition: event.target.value } : edge))} placeholder="e.g. approved / rejected / value" /></label>
              <button type="button" onClick={() => { setEdges((current) => current.filter((edge) => edge.id !== selectedEdge.id)); clearSelection(); }} className="btn-secondary h-8 w-full text-[10px] text-rose-700"><Trash2 size={12} />Delete connection</button>
            </div>
            : <div className="space-y-3">
              <div><h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Workflow settings</h3><p className="mt-1 text-[9px] text-slate-400">Select a node to edit its properties, or edit the workflow metadata here.</p></div>
              <label className="field-label !mb-0">Description<textarea className="field mt-1 h-20 py-1.5 text-[10px]" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What does this workflow do?" /></label>
              <label className="field-label !mb-0">Module<select className="field mt-1 h-8 text-[10px]" value={module} onChange={(event) => setModule(event.target.value)}>{MODULE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label className="field-label !mb-0">Department code<input className="field mt-1 h-8 text-[10px]" value={departmentCode} onChange={(event) => setDepartmentCode(event.target.value.toUpperCase())} placeholder="e.g. HRA" /></label>
              <label className="field-label !mb-0">Test context (JSON)<textarea className="field mt-1 h-20 font-mono text-[9px]" value={testContext} onChange={(event) => setTestContext(event.target.value)} placeholder='{"priority":"high"}' /></label>
            </div>}
        </aside>
      </div>

      <div className="flex h-[210px] shrink-0 flex-col border-t border-slate-200 bg-white">
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-slate-200 px-2">
          {([["validation", `Validation (${errors.length} errors, ${warnings.length} warnings)`], ["executions", `Execution logs (${executions.length})`], ["versions", `Version history (${versions.length})`]] as const).map(([key, label]) => <button key={key} type="button" onClick={() => void openPanel(key)} className={`px-2.5 py-1 text-[10px] font-medium ${panel === key ? "bg-rose-50 text-[#b81720]" : "text-slate-500 hover:text-slate-800"}`}>{label}</button>)}
          <span className="ml-auto hidden text-[9px] text-slate-400 sm:block">{workflow.updated_at ? `Draft updated ${new Date(workflow.updated_at).toLocaleString()}` : ""}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
          {panel === "validation" && <div className="space-y-1.5">
            <button type="button" onClick={() => setIssues(validateWorkflow(definition))} className="btn-secondary h-7 text-[9px]"><ShieldCheck size={12} />Run validation</button>
            {!issues.length && <p className="text-[10px] text-emerald-700">Workflow is valid: one Start, reachable steps and valid connections.</p>}
            {issues.map((issue, index) => <div key={index} className={`flex items-start gap-1.5 text-[10px] ${issue.level === "error" ? "text-rose-700" : "text-amber-700"}`}><AlertTriangle size={12} className="mt-0.5 shrink-0" /><span>{issue.message}</span>{issue.nodeId && <button type="button" className="ml-auto text-slate-500 underline" onClick={() => { setSelectedNodeId(issue.nodeId!); setSelectedEdgeId(""); }}>select node</button>}</div>)}
          </div>}
          {panel === "executions" && <div className="space-y-3">
            {!executions.length && <p className="text-[10px] text-slate-500">No executions yet. Click “Test run” to execute this workflow through the engine.</p>}
            <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
              {executions.length > 0 && <div className="space-y-1">
                {executions.map((execution) => <button key={execution.id} type="button" onClick={() => setActiveExecutionId(execution.id)} className={`w-full border px-2 py-1.5 text-left text-[9px] ${activeExecutionId === execution.id ? "border-[#E21521] bg-rose-50/50" : "border-slate-200 hover:bg-slate-50"}`}>
                  <span className="flex items-center justify-between"><b>{execution.mode} run</b><b className={STATUS_BADGE[execution.status] || "text-slate-600"}>{execution.status}</b></span>
                  <span className="mt-0.5 block text-slate-500">{new Date(execution.started_at).toLocaleString()}{execution.version_number ? ` · v${execution.version_number}` : ""}</span>
                </button>)}
              </div>}
              {activeExecution && <div className="min-w-0 border border-slate-200 bg-slate-50/60 p-2.5">
                <WorkflowExecutionViewer execution={activeExecution} definition={definition} />
                {activeExecution.status === "waiting" && <div className="mt-2 flex gap-2"><button type="button" disabled={busy === "action"} onClick={() => void executionAction(activeExecution.id, "approve")} className="btn-primary h-7 text-[9px]"><Check size={12} />Approve</button><button type="button" disabled={busy === "action"} onClick={() => void executionAction(activeExecution.id, "reject")} className="btn-secondary h-7 text-[9px] text-rose-700"><XCircle size={12} />Reject</button></div>}
              </div>}
            </div>
          </div>}
          {panel === "versions" && <div className="space-y-1.5">
            {!versions.length && <p className="text-[10px] text-slate-500">No published versions yet. Publish the workflow to create version 1.</p>}
            {versions.map((version) => <div key={version.id} className="flex flex-wrap items-center gap-2 border border-slate-200 px-2 py-1.5 text-[10px]">
              <b>v{version.version}</b>
              <span className="text-slate-500">{new Date(version.created_at).toLocaleString()}{version.published_by_name ? ` · ${version.published_by_name}` : ""}</span>
              <span className="min-w-0 flex-1 truncate text-slate-600">{version.change_note}</span>
              <span className="text-[9px] text-slate-400">{version.definition.nodes.length} nodes</span>
              <button type="button" onClick={() => restoreVersion(version)} className="btn-secondary h-6 text-[9px]">Load into editor</button>
            </div>)}
          </div>}
        </div>
      </div>
    </div>

    {publishOpen && <div className="anim-backdrop-in fixed inset-0 z-[80] grid place-items-center bg-slate-950/40 p-4 backdrop-blur-[2px]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPublishOpen(false); }}>
      <div role="dialog" aria-modal="true" className="surface anim-modal-in w-full max-w-md overflow-hidden shadow-2xl"><div className="h-[2px] w-full bg-[#E21521]"/><div className="p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Publish workflow</h2><button type="button" onClick={() => setPublishOpen(false)}><X size={16} /></button></div>
        <p className="text-[10px] leading-4 text-slate-500">Publishing creates an immutable version. Running executions keep the version they started with, so they are not changed by this publish.</p>
        <label className="field-label mt-3">Change note<input autoFocus className="field mt-1" value={publishNote} onChange={(event) => setPublishNote(event.target.value)} placeholder="What changed?" /></label>
        <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setPublishOpen(false)}>Cancel</button><button type="button" className="btn-primary" disabled={busy === "publish" || errors.length > 0} onClick={() => void publish()}>{busy === "publish" ? <LoaderCircle size={13} className="animate-spin" /> : <Send size={13} />}Publish version</button></div>
      </div></div>
    </div>}
    {confirmation && <div className="anim-backdrop-in fixed inset-0 z-[90] grid place-items-center bg-slate-950/40 p-4 backdrop-blur-[2px]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmation(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="workflow-confirm-title" className="surface anim-modal-in w-full max-w-md overflow-hidden shadow-2xl"><div className="h-[2px] w-full bg-[#E21521]"/><div className="p-5">
        <h2 id="workflow-confirm-title" className="text-sm font-semibold">{confirmation.kind === "delete-workflow" ? "Delete workflow?" : `Load version ${confirmation.version.version}?`}</h2>
        <p className="mt-2 text-xs leading-5 text-slate-500">{confirmation.kind === "delete-workflow" ? "This removes the workflow, its versions, and its execution history." : "This replaces the current editor contents. Save as a draft to keep the restored version."}</p>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => setConfirmation(null)}>Cancel</button><button type="button" className={`h-8 px-3 text-[10px] font-medium text-white ${confirmation.kind === "delete-workflow" ? "bg-rose-700 hover:bg-rose-800" : "bg-[#b81720] hover:bg-[#94111a]"}`} onClick={() => { const action = confirmation; setConfirmation(null); if (action.kind === "delete-workflow") void deleteWorkflow(); else applyVersion(action.version); }}>{confirmation.kind === "delete-workflow" ? "Delete workflow" : "Load version"}</button></div>
      </div></section>
    </div>}
  </div>;
}
