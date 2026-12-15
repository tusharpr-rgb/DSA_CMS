"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Activity, AlertTriangle, Bell, Building2, Check, CheckCircle2,
  CirclePlay, Clock3, Download, GitBranch, History, LoaderCircle, Maximize2, MousePointer2, Play, Plus, RotateCcw, Save, Search,
  Settings2, ShieldCheck, Trash2, Users, Workflow, X, ZoomIn, ZoomOut,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type NodeKind = "trigger" | "approval" | "task" | "condition" | "notification" | "complete";
type NodeStatus = "idle" | "running" | "success" | "error";
type FlowNode = {
  id: string;
  kind: NodeKind;
  title: string;
  detail: string;
  owner: string;
  integration: string;
  x: number;
  y: number;
  status: NodeStatus;
  simulateFailure: boolean;
};
type FlowEdge = { id: string; source: string; target: string; label: string };
type RunLog = { time: string; tone: "info" | "success" | "error"; message: string };
type WorkflowRequest = { id: string; title: string; department: string; status: string; assignee?: string };
type WorkflowHistoryEvent = { id: string; time: string; action: string; detail: string; requestId: string };

const FLOW_WIDTH = 1480;
const FLOW_HEIGHT = 680;
const NODE_WIDTH = 208;
const NODE_HEIGHT = 132;
const arrangeFlow = (items: FlowNode[]) => items.map((node, index) => {
  const columns = 5;
  const row = Math.floor(index / columns);
  const slot = index % columns;
  const column = row % 2 === 0 ? slot : columns - slot - 1;
  return { ...node, x: 34 + column * 286, y: 34 + row * 158 };
});
const nodeKinds: { kind: NodeKind; label: string; icon: LucideIcon }[] = [
  { kind: "trigger", label: "Trigger", icon: CirclePlay },
  { kind: "task", label: "Action", icon: Workflow },
  { kind: "approval", label: "Approval", icon: ShieldCheck },
  { kind: "condition", label: "Condition", icon: GitBranch },
  { kind: "notification", label: "Notify", icon: Bell },
  { kind: "complete", label: "Complete", icon: CheckCircle2 },
];
const flowTemplates = [
  {
    name: "Employee Exit Clearance",
    department: "HR & Administration",
    nodes: [
      { id: "request", kind: "trigger" as const, title: "Exit request received", detail: "Employee submits a separation request", owner: "HR", integration: "MSI platform", x: 55, y: 260 },
      { id: "manager", kind: "approval" as const, title: "Manager review", detail: "Confirm handover and last working day", owner: "Line manager", integration: "Approval", x: 315, y: 260 },
      { id: "finance", kind: "task" as const, title: "Finance clearance", detail: "Close advances and settle claims", owner: "Finance", integration: "Odoo", x: 585, y: 105 },
      { id: "it", kind: "task" as const, title: "IT & asset return", detail: "Revoke access and confirm asset return", owner: "Digital Systems", integration: "Microsoft 365", x: 585, y: 420 },
      { id: "hr", kind: "approval" as const, title: "HR verification", detail: "Review all department clearances", owner: "HR Head", integration: "Approval", x: 865, y: 260 },
      { id: "close", kind: "notification" as const, title: "Close case & notify", detail: "Issue final confirmation and archive", owner: "HR", integration: "Email", x: 1135, y: 260 },
    ],
    edges: [
      { id: "e1", source: "request", target: "manager", label: "Submitted" },
      { id: "e2", source: "manager", target: "finance", label: "Approved" },
      { id: "e3", source: "manager", target: "it", label: "Approved" },
      { id: "e4", source: "finance", target: "hr", label: "Cleared" },
      { id: "e5", source: "it", target: "hr", label: "Cleared" },
      { id: "e6", source: "hr", target: "close", label: "Verified" },
    ],
  },
  {
    name: "HR Task Review",
    department: "HR & Administration",
    nodes: [
      { id: "request", kind: "trigger" as const, title: "Task submitted", detail: "A new HR work item enters the queue", owner: "HR team", integration: "MSI platform", x: 75, y: 270 },
      { id: "assign", kind: "task" as const, title: "Assign an owner", detail: "Route to the correct HR specialist", owner: "HR Head", integration: "Assignment", x: 365, y: 270 },
      { id: "review", kind: "approval" as const, title: "Review outcome", detail: "Check evidence and completion notes", owner: "Department Head", integration: "Approval", x: 665, y: 270 },
      { id: "notify", kind: "notification" as const, title: "Notify requester", detail: "Send the result and close the item", owner: "HR team", integration: "Email", x: 965, y: 270 },
    ],
    edges: [
      { id: "e1", source: "request", target: "assign", label: "New" },
      { id: "e2", source: "assign", target: "review", label: "Assigned" },
      { id: "e3", source: "review", target: "notify", label: "Approved" },
    ],
  },
  {
    name: "Finance Invoice Approval",
    department: "Finance",
    nodes: [
      { id: "invoice", kind: "trigger" as const, title: "Invoice received", detail: "Invoice is added to the review queue", owner: "Finance", integration: "Email", x: 70, y: 270 },
      { id: "validate", kind: "task" as const, title: "Validate invoice", detail: "Match vendor, purchase order and amount", owner: "Finance team", integration: "Odoo", x: 360, y: 270 },
      { id: "limit", kind: "condition" as const, title: "Approval threshold", detail: "Route by amount and cost centre", owner: "Finance", integration: "Rules", x: 650, y: 270 },
      { id: "approve", kind: "approval" as const, title: "Budget owner approval", detail: "Approve or return with remarks", owner: "Budget owner", integration: "Approval", x: 950, y: 130 },
      { id: "post", kind: "task" as const, title: "Post payment", detail: "Record the approved invoice", owner: "Accounts", integration: "Odoo", x: 950, y: 415 },
      { id: "notify", kind: "notification" as const, title: "Notify requester", detail: "Share the approval result", owner: "Finance", integration: "Email", x: 1230, y: 270 },
    ],
    edges: [
      { id: "e1", source: "invoice", target: "validate", label: "Received" },
      { id: "e2", source: "validate", target: "limit", label: "Valid" },
      { id: "e3", source: "limit", target: "approve", label: "Within limit" },
      { id: "e4", source: "limit", target: "post", label: "Auto approved" },
      { id: "e5", source: "approve", target: "notify", label: "Approved" },
      { id: "e6", source: "post", target: "notify", label: "Posted" },
    ],
  },
  {
    name: "MSI Central Request to Delivery",
    department: "Digital Systems & Automation",
    nodes: [
      { id: "intake", kind: "trigger" as const, title: "Department request", detail: "A department submits a process automation request.", owner: "Department requester", integration: "MSI platform", x: 55, y: 270 },
      { id: "triage", kind: "task" as const, title: "DSA review & triage", detail: "Review scope, priority, ownership and fit across MSI.", owner: "DSA Super Admin", integration: "Central intake", x: 335, y: 270 },
      { id: "requirements", kind: "approval" as const, title: "Requirements & approval", detail: "Confirm process steps, data access and department approval.", owner: "DSA + department head", integration: "Review gate", x: 615, y: 270 },
      { id: "build", kind: "task" as const, title: "Build department workflow", detail: "Configure a separate workflow for the requesting department.", owner: "Assigned DSA team", integration: "Department workspace", x: 895, y: 270 },
      { id: "users", kind: "task" as const, title: "Department user action", detail: "Assigned users complete and review their workflow steps.", owner: "Department users", integration: "User workspace", x: 1175, y: 120 },
      { id: "release", kind: "complete" as const, title: "Test, release & monitor", detail: "Record the test result, release decision and any errors.", owner: "DSA + department", integration: "Monitoring", x: 1175, y: 415 },
    ],
    edges: [
      { id: "central-1", source: "intake", target: "triage", label: "Submitted" },
      { id: "central-2", source: "triage", target: "requirements", label: "Accepted for review" },
      { id: "central-3", source: "requirements", target: "build", label: "Approved" },
      { id: "central-4", source: "build", target: "users", label: "Assigned" },
      { id: "central-5", source: "users", target: "release", label: "Ready to test" },
    ],
  },
];
const freshNode = (kind: NodeKind, index: number): FlowNode => {
  const definition = nodeKinds.find((item) => item.kind === kind)!;
  const slots = [{ x: 330, y: 90 }, { x: 330, y: 420 }, { x: 860, y: 90 }, { x: 860, y: 420 }, { x: 1120, y: 90 }, { x: 1120, y: 420 }];
  return {
    id: `node-${Date.now()}-${index}`,
    kind,
    title: `${definition.label} step`,
    detail: "Configure this step for the department workflow.",
    owner: "Unassigned",
    integration: "None",
    x: slots[index % slots.length].x,
    y: slots[index % slots.length].y,
    status: "idle",
    simulateFailure: false,
  };
};
const newRunLog = (tone: RunLog["tone"], message: string): RunLog => ({
  time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  tone,
  message,
});
const escapeXml = (value: string) => value.replace(/[<>&"']/g, (char) => {
  const entities: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" };
  return entities[char] || char;
});
const asFlowNodes = (items: typeof flowTemplates[number]["nodes"]): FlowNode[] => items.map((item) => ({ ...item, status: "idle" as const, simulateFailure: false }));
function createRequestWorkflow(request: WorkflowRequest) {
  const title = request.title.toLowerCase();
  const isHrRequest = request.department === "HR & Administration";
  const isFinanceRequest = request.department === "Finance";
  const template = isFinanceRequest && title.includes("invoice")
    ? flowTemplates.find((item) => item.name === "Finance Invoice Approval")
    : isHrRequest && (title.includes("exit") || title.includes("separation"))
      ? flowTemplates.find((item) => item.name === "Employee Exit Clearance")
      : isHrRequest && title.includes("task")
        ? flowTemplates.find((item) => item.name === "HR Task Review")
        : undefined;
  if (template) return { name: request.title, nodes: asFlowNodes(template.nodes), edges: template.edges.map((edge) => ({ ...edge })) };

  const node = (id: string, kind: NodeKind, title: string, detail: string, owner: string, integration: string, x: number): FlowNode => ({ id, kind, title, detail, owner, integration, x, y: 270, status: "idle", simulateFailure: false });
  return {
    name: request.title,
    nodes: [
      node("request", "trigger", "Request received", `${request.title} submitted by ${request.department}.`, request.department, "MSI request", 45),
      node("analysis", "task", "Analyse the process", "Review the current steps, documents and exceptions.", "DSA analyst", "Requirements", 325),
      node("approval", "approval", "Department approval", "Confirm scope and process ownership with the requesting team.", "Department head", "Approval", 605),
      node("automation", "task", "Build the automation", "Configure actions and routing for this request.", "DSA delivery", "Workflow action", 885),
      node("complete", "complete", "Test & hand over", "Validate the result and record the release decision.", "DSA + department", "Testing", 1165),
    ],
    edges: [
      { id: "request-analysis", source: "request", target: "analysis", label: "Submitted" },
      { id: "analysis-approval", source: "analysis", target: "approval", label: "Ready for review" },
      { id: "approval-build", source: "approval", target: "automation", label: "Approved" },
      { id: "build-test", source: "automation", target: "complete", label: "Ready to test" },
    ],
  };
}

export function WorkflowBuilder({ departments, requests, published, setPublished, onToast }: {
  departments: string[];
  requests: WorkflowRequest[];
  published: boolean;
  setPublished: (value: boolean) => void;
  onToast: (message: string) => void;
}) {
  return <WorkflowLibrary departments={departments} requests={requests} published={published} setPublished={setPublished} onToast={onToast}/>;
}

type LibraryFlow = { id: string; title: string; department: string; request?: WorkflowRequest; source: "request" | "template" | "custom" };
type RuntimeState = { errors: number; running: number };
const workflowStorageKey = (flow: LibraryFlow) => flow.request
  ? `msi-workflow-${flow.department.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${flow.request.id}`
  : `msi-workflow-flow-${flow.id}`;

function WorkflowLibrary({ departments, requests, published, setPublished, onToast }: {
  departments: string[]; requests: WorkflowRequest[]; published: boolean; setPublished: (value: boolean) => void; onToast: (message: string) => void;
}) {
  const [activeFlow, setActiveFlow] = useState<LibraryFlow | null>(null);
  const [query, setQuery] = useState("");
  const [filterDepartment, setFilterDepartment] = useState("All departments");
  const [customFlows, setCustomFlows] = useState<LibraryFlow[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [titleOverrides, setTitleOverrides] = useState<Record<string, string>>({});
  const [runtime, setRuntime] = useState<Record<string, RuntimeState>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [newDepartment, setNewDepartment] = useState(departments[0] || "HR & Administration");
  const [newTitle, setNewTitle] = useState("");
  useEffect(() => {
    try {
      setCustomFlows(JSON.parse(localStorage.getItem("msi-workflow-library-custom") || "[]"));
      setHidden(JSON.parse(localStorage.getItem("msi-workflow-library-hidden") || "[]"));
      setTitleOverrides(JSON.parse(localStorage.getItem("msi-workflow-library-titles") || "{}"));
    } catch { setCustomFlows([]); setHidden([]); }
  }, []);
  const requestFlows: LibraryFlow[] = useMemo(() => requests.map((request) => ({ id: `request-${request.id}`, title: request.title, department: request.department, request, source: "request" })), [requests]);
  const represented = useMemo(() => new Set(requests.map((request) => `${request.department}|${request.title.toLowerCase()}`)), [requests]);
  const templateFlows: LibraryFlow[] = useMemo(() => flowTemplates.filter((template) => !represented.has(`${template.department}|${template.name.toLowerCase()}`)).map((template) => ({ id: `template-${template.department}-${template.name}`, title: template.name, department: template.department, source: "template" })), [represented]);
  const flows = useMemo(() => [...requestFlows, ...templateFlows, ...customFlows].map((flow) => ({ ...flow, title: titleOverrides[flow.id] || flow.title })).filter((flow) => !hidden.includes(flow.id)), [requestFlows, templateFlows, customFlows, titleOverrides, hidden]);
  const filtered = flows.filter((flow) => (filterDepartment === "All departments" || flow.department === filterDepartment) && `${flow.title} ${flow.department} ${flow.request?.id || ""}`.toLowerCase().includes(query.toLowerCase()));
  const counts = departments.map((department) => ({ department, count: flows.filter((flow) => flow.department === department).length }));
  useEffect(() => {
    const refreshRuntime = () => {
      const next: Record<string, RuntimeState> = {};
      flows.forEach((flow) => {
        try {
          const saved = localStorage.getItem(workflowStorageKey(flow));
          const data = saved ? JSON.parse(saved) as { nodes?: FlowNode[] } : undefined;
          const nodes = data?.nodes || [];
          next[flow.id] = { errors: nodes.filter((node) => node.status === "error").length, running: nodes.filter((node) => node.status === "running").length };
        } catch { next[flow.id] = { errors: 0, running: 0 }; }
      });
      setRuntime(next);
    };
    refreshRuntime();
    const timer = window.setInterval(refreshRuntime, 1800);
    return () => window.clearInterval(timer);
  }, [flows]);
  function createFlow() {
    const title = newTitle.trim();
    if (!title) return;
    const flow: LibraryFlow = { id: `custom-${Date.now()}`, title, department: newDepartment, source: "custom" };
    const next = [flow, ...customFlows]; setCustomFlows(next); localStorage.setItem("msi-workflow-library-custom", JSON.stringify(next));
    setActiveFlow(flow); setCreateOpen(false); setNewTitle("");
  }
  function deleteFlow(flow: LibraryFlow) {
    const next = [...hidden, flow.id]; setHidden(next); localStorage.setItem("msi-workflow-library-hidden", JSON.stringify(next));
    if (flow.source === "custom") { const custom = customFlows.filter((item) => item.id !== flow.id); setCustomFlows(custom); localStorage.setItem("msi-workflow-library-custom", JSON.stringify(custom)); }
    localStorage.removeItem(workflowStorageKey(flow));
    onToast(`“${flow.title}” removed from the workflow library.`);
  }
  function renameFlow(id: string, title: string) { const next = { ...titleOverrides, [id]: title }; setTitleOverrides(next); localStorage.setItem("msi-workflow-library-titles", JSON.stringify(next)); }
  if (activeFlow) return <WorkflowEditor key={activeFlow.id} requests={requests} initialWorkflowId={activeFlow.id} initialRequestId={activeFlow.request?.id || ""} initialDepartment={activeFlow.department} initialTitle={activeFlow.title} published={published} setPublished={setPublished} onToast={onToast} onRename={(title) => renameFlow(activeFlow.id, title)} onBack={() => setActiveFlow(null)} onDelete={() => { deleteFlow(activeFlow); setActiveFlow(null); }} />;
  return <div className="flex min-h-[calc(100vh-126px)] flex-col gap-3 overflow-visible xl:-ml-4 xl:w-[calc(100%+2rem)]">
    <header className="flex shrink-0 flex-wrap items-end justify-between gap-3"><div><p className="mb-1 text-[10px] font-semibold uppercase tracking-[.16em] text-[#E21521]">DSA · central workflow operations</p><h1 className="text-xl font-semibold tracking-tight text-slate-900">Platform workflow overview</h1><p className="mt-1 text-[11px] text-slate-500">Follow work from department request and DSA review through delivery, testing and users.</p></div><button type="button" onClick={() => setCreateOpen(true)} className="btn-primary h-9"><Plus size={14}/>New workflow</button></header>
    <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5"><div className="surface p-3"><strong className="block text-xl">{departments.length}</strong><span className="text-[10px] text-slate-500">Departments</span></div><div className="surface p-3"><strong className="block text-xl">{requests.length}</strong><span className="text-[10px] text-slate-500">Automation requests</span></div><div className="surface p-3"><strong className="block text-xl">{requests.filter((item) => ["In Development", "Testing", "Approved"].includes(item.status)).length}</strong><span className="text-[10px] text-slate-500">In delivery / testing</span></div><div className="surface p-3"><strong className="block text-xl">{requests.filter((item) => item.status === "Completed").length}</strong><span className="text-[10px] text-slate-500">Completed</span></div><div className="surface p-3"><strong className="block text-xl text-rose-700">{Object.values(runtime).reduce((sum, value) => sum + value.errors, 0)}</strong><span className="text-[10px] text-slate-500">Workflow step errors</span></div></div>
    <section className="surface shrink-0 overflow-hidden"><div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5"><div><h2 className="text-[11px] font-semibold">MSI end-to-end work path</h2><p className="mt-0.5 text-[9px] text-slate-500">Central DSA control with department-owned workflows and user execution.</p></div><span className="inline-flex items-center gap-1.5 text-[9px] text-emerald-700"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500"/>Live local status</span></div><div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-5">{[{title:"Department request",detail:`${requests.length} requests`,icon:Building2},{title:"DSA review",detail:`${requests.filter((x)=>["New","Under Review","Requirements Analysis"].includes(x.status)).length} awaiting / in review`,icon:ShieldCheck},{title:"Department workflow",detail:`${flows.length} workflow records`,icon:Workflow},{title:"Assigned users",detail:`${requests.filter((x)=>x.assignee!=="Unassigned").length} requests have an owner`,icon:Users},{title:"Test & monitor",detail:`${requests.filter((x)=>x.status==="Testing").length} testing · ${Object.values(runtime).reduce((n,x)=>n+x.errors,0)} errors`,icon:Activity}].map((step,index)=>{const Icon=step.icon;return <div key={step.title} className="relative flex min-h-[62px] items-center gap-2 border border-slate-200 bg-slate-50/60 px-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center bg-white text-slate-700"><Icon size={15}/></span><span className="min-w-0"><b className="block truncate text-[9px]">{step.title}</b><small className="mt-1 block truncate text-[8px] text-slate-500">{step.detail}</small></span>{index<4&&<span className="absolute -right-1.5 top-1/2 z-10 hidden h-3 w-3 -translate-y-1/2 items-center justify-center bg-white text-slate-400 xl:flex">›</span>}</div>})}</div></section>
    <section className="shrink-0"><div className="mb-2 flex items-center justify-between"><h2 className="text-[11px] font-semibold">Department delivery status</h2><button onClick={()=>setFilterDepartment("All departments")} className="text-[9px] text-[#E21521] hover:underline">Show all departments</button></div><div className="grid max-h-[25vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 xl:grid-cols-5">{departments.map((department)=>{const deptRequests=requests.filter((item)=>item.department===department);const deptFlows=flows.filter((flow)=>flow.department===department);const activeCount=deptRequests.filter((item)=>["Approved","In Development","Testing"].includes(item.status)).length;const errorCount=deptFlows.reduce((sum,flow)=>sum+(runtime[flow.id]?.errors||0),0);return <button key={department} onClick={()=>setFilterDepartment(department)} className={`surface p-3 text-left transition hover:border-slate-400 ${filterDepartment===department?"ring-1 ring-[#E21521]/40":""}`}><div className="flex items-start justify-between gap-2"><b className="line-clamp-2 text-[9px] leading-4">{department}</b><span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[8px]">{deptFlows.length} flows</span></div><div className="mt-2 grid grid-cols-3 gap-1 text-[8px]"><span><strong className="block text-[12px]">{deptRequests.length}</strong><small className="text-slate-500">Requests</small></span><span><strong className="block text-[12px]">{activeCount}</strong><small className="text-slate-500">In progress</small></span><span><strong className={`block text-[12px] ${errorCount?"text-rose-700":""}`}>{errorCount}</strong><small className="text-slate-500">Errors</small></span></div></button>})}</div></section>
    <div className="grid min-h-[420px] gap-3 xl:grid-cols-[220px_minmax(0,1fr)]"><aside className="surface p-3"><h2 className="mb-2 text-[11px] font-semibold">Workflow list</h2><button onClick={() => setFilterDepartment("All departments")} className={`mb-1 flex w-full items-center justify-between px-2 py-2 text-left text-[10px] ${filterDepartment === "All departments" ? "bg-slate-100 text-[#E21521]" : "hover:bg-slate-50"}`}><span>All departments</span><b>{flows.length}</b></button>{counts.map(({ department, count }) => <button key={department} onClick={() => setFilterDepartment(department)} className={`mb-1 flex w-full items-center justify-between px-2 py-2 text-left text-[10px] ${filterDepartment === department ? "bg-slate-100 text-[#E21521]" : "hover:bg-slate-50"}`}><span className="truncate">{department}</span><b>{count}</b></button>)}</aside><section className="surface flex min-h-[420px] flex-col overflow-hidden"><div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3"><div><h2 className="text-[12px] font-semibold">{filterDepartment === "All departments" ? "All workflows" : filterDepartment}</h2><p className="mt-0.5 text-[9px] text-slate-500">Open a flow to view its diagram, settings and complete history.</p></div><label className="relative"><Search size={13} className="absolute left-2.5 top-2.5 text-slate-400"/><input className="field h-8 w-[230px] pl-8 text-[10px]" placeholder="Search workflows" value={query} onChange={(event) => setQuery(event.target.value)}/></label></div><div className="min-h-[320px] flex-1 overflow-y-auto">{filtered.length ? <div className="divide-y divide-slate-100">{filtered.map((flow) => <article key={flow.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50/70"><div className="grid h-9 w-9 shrink-0 place-items-center bg-slate-100 text-[#E21521]"><Workflow size={16}/></div><div className="min-w-[180px] flex-1"><h3 className="text-[11px] font-semibold">{flow.title}</h3><p className="mt-1 text-[9px] text-slate-500">{flow.department}{flow.request ? ` · ${flow.request.id} · ${flow.request.status}` : " · Department-owned"}</p></div><span className={`inline-flex items-center gap-1.5 text-[9px] ${runtime[flow.id]?.errors ? "text-rose-700" : runtime[flow.id]?.running ? "text-blue-700" : "text-slate-500"}`}><span className={`h-1.5 w-1.5 rounded-full ${runtime[flow.id]?.errors ? "bg-rose-600" : runtime[flow.id]?.running ? "animate-pulse bg-blue-600" : "bg-emerald-500"}`}/>{runtime[flow.id]?.errors ? `${runtime[flow.id].errors} step error(s)` : runtime[flow.id]?.running ? "Running now" : flow.request?.status || "Ready to configure"}</span><span className="text-[9px] text-slate-500">{flow.request ? "Request workflow" : "Department workflow"}</span><div className="flex gap-1"><button onClick={() => setActiveFlow(flow)} className="btn-secondary h-8 text-[9px]">Open diagram</button><button title="Remove workflow" onClick={() => deleteFlow(flow)} className="grid h-8 w-8 place-items-center border border-slate-200 text-slate-500 hover:text-rose-600"><Trash2 size={13}/></button></div></article>)}</div> : <div className="grid h-full place-items-center p-8 text-center"><div><Workflow className="mx-auto mb-2 text-slate-300" size={28}/><p className="text-[11px] font-medium">No workflows match this view</p><p className="mt-1 text-[9px] text-slate-500">Choose another department or create a workflow.</p></div></div>}</div></section></div>
    {createOpen && <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false); }}><div role="dialog" aria-modal="true" aria-labelledby="new-workflow-title" className="surface w-full max-w-md p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 id="new-workflow-title" className="text-sm font-semibold">Create department workflow</h2><button onClick={() => setCreateOpen(false)}><X size={16}/></button></div><label className="field-label">Workflow name<input className="field mt-1" value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="e.g. Leave approval" autoFocus/></label><label className="field-label mt-3">Department<select className="field mt-1" value={newDepartment} onChange={(event) => setNewDepartment(event.target.value)}>{departments.map((item) => <option key={item}>{item}</option>)}</select></label><div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={() => setCreateOpen(false)}>Cancel</button><button className="btn-primary" onClick={createFlow}><Plus size={13}/>Create and edit</button></div></div></div>}
  </div>;
}

function WorkflowEditor({ requests, initialWorkflowId, initialRequestId, initialDepartment, initialTitle, published, setPublished, onToast, onRename, onBack, onDelete }: {
  requests: WorkflowRequest[]; initialWorkflowId: string; initialRequestId: string; initialDepartment: string; initialTitle: string; published: boolean; setPublished: (value: boolean) => void; onToast: (message: string) => void; onRename: (title: string) => void; onBack: () => void; onDelete: () => void;
}) {
  const [department, setDepartment] = useState(initialDepartment);
  const [selectedRequestId, setSelectedRequestId] = useState(initialRequestId);
  const [workflowName, setWorkflowName] = useState(initialTitle);
  const [showHistory, setShowHistory] = useState(false);
  const [nodes, setNodes] = useState<FlowNode[]>(() => asFlowNodes(flowTemplates[0].nodes));
  const [edges, setEdges] = useState<FlowEdge[]>(flowTemplates[0].edges);
  const [selectedId, setSelectedId] = useState<string | null>("manager");
  const [targetId, setTargetId] = useState("");
  const [edgeLabel, setEdgeLabel] = useState("Approved");
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [showInspector, setShowInspector] = useState(true);
  const [running, setRunning] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 480 });
  const [issues, setIssues] = useState<string[]>([]);
  const [logs, setLogs] = useState<RunLog[]>([{ time: "READY", tone: "info", message: "Canvas ready. Drag a node to arrange the flow." }]);
  const [history, setHistory] = useState<WorkflowHistoryEvent[]>([]);
  const [loadedStorageKey, setLoadedStorageKey] = useState("");
  const [activeTemplate, setActiveTemplate] = useState(flowTemplates[0].name);
  const canvasRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLElement>(null);
  const panRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const nodeDragRef = useRef<{ id: string; x: number; y: number; nodeX: number; nodeY: number } | null>(null);
  const selectedNode = nodes.find((node) => node.id === selectedId) ?? null;
  const selectedRequest = requests.find((request) => request.id === selectedRequestId);
  useEffect(() => { setDepartment(initialDepartment); setSelectedRequestId(initialRequestId); setWorkflowName(initialTitle); }, [initialDepartment, initialRequestId, initialTitle]);
  const storageKey = selectedRequestId ? `msi-workflow-${department.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${selectedRequestId}` : `msi-workflow-flow-${initialWorkflowId}`;
  const scaleToFit = Math.min((canvasSize.width - 24) / FLOW_WIDTH, (canvasSize.height - 24) / FLOW_HEIGHT);
  const scale = Math.max(0.25, scaleToFit * zoom);
  const translateX = pan.x + (canvasSize.width - FLOW_WIDTH * scale) / 2;
  const translateY = pan.y + (canvasSize.height - FLOW_HEIGHT * scale) / 2;
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setCanvasSize({ width: rect.width, height: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const value = JSON.parse(saved) as { name?: string; nodes?: FlowNode[]; edges?: FlowEdge[]; published?: boolean; history?: WorkflowHistoryEvent[] };
        if (value.nodes?.length && Array.isArray(value.edges)) {
          setWorkflowName(value.name || flowTemplates[0].name);
          setActiveTemplate(value.name || "Custom workflow");
          const verticalRange = Math.max(...value.nodes.map((node) => node.y)) - Math.min(...value.nodes.map((node) => node.y));
          setNodes(value.nodes.length > 6 && verticalRange < NODE_HEIGHT * 1.5 ? arrangeFlow(value.nodes) : value.nodes);
          setEdges(value.edges);
          setPublished(Boolean(value.published));
          setHistory(Array.isArray(value.history) ? value.history : []);
        } else if (selectedRequest) {
          const draft = createRequestWorkflow(selectedRequest);
          setWorkflowName(draft.name); setActiveTemplate("Request-based draft"); setNodes(draft.nodes); setEdges(draft.edges); setSelectedId(draft.nodes[1]?.id ?? draft.nodes[0]?.id); setPublished(false);
          setHistory([{ id: `history-${Date.now()}`, time: new Date().toLocaleString(), action: "Workflow draft created", detail: "Prepared from this automation request.", requestId: selectedRequest.id }]);
        } else { setHistory([]); loadInitialWorkflow(); }
      } else if (selectedRequest) {
        const draft = createRequestWorkflow(selectedRequest);
        setWorkflowName(draft.name); setActiveTemplate("Request-based draft"); setNodes(draft.nodes); setEdges(draft.edges); setSelectedId(draft.nodes[1]?.id ?? draft.nodes[0]?.id); setPublished(false);
        setHistory([{ id: `history-${Date.now()}`, time: new Date().toLocaleString(), action: "Workflow draft created", detail: "Prepared from this automation request.", requestId: selectedRequest.id }]);
        setLogs([newRunLog("info", `A separate draft was opened for ${selectedRequest.id}.`)]);
      } else { setHistory([]); loadInitialWorkflow(); }
    } catch {
      if (selectedRequest) {
        const draft = createRequestWorkflow(selectedRequest);
        setWorkflowName(draft.name); setActiveTemplate("Request-based draft"); setNodes(draft.nodes); setEdges(draft.edges); setSelectedId(draft.nodes[1]?.id ?? draft.nodes[0]?.id); setPublished(false);
        setHistory([{ id: `history-${Date.now()}`, time: new Date().toLocaleString(), action: "Workflow draft created", detail: "Prepared from this automation request.", requestId: selectedRequest.id }]);
      } else { setHistory([]); loadInitialWorkflow(); }
    }
    setLoadedStorageKey(storageKey);
    setIssues([]);
    setPan({ x: 0, y: 0 });
  }, [department, selectedRequestId, initialTitle]);

  useEffect(() => {
    if (loadedStorageKey !== storageKey) return;
    window.localStorage.setItem(storageKey, JSON.stringify({ name: workflowName, nodes, edges, published, history }));
  }, [loadedStorageKey, storageKey, workflowName, nodes, edges, published, history]);

  function recordHistory(action: string, detail: string) {
    const event: WorkflowHistoryEvent = { id: `history-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, time: new Date().toLocaleString(), action, detail, requestId: selectedRequestId || initialWorkflowId };
    setHistory((current) => [event, ...current].slice(0, 80));
  }

  function loadTemplate(template: typeof flowTemplates[number]) {
    setWorkflowName(template.name);
    setActiveTemplate(template.name);
    setNodes(asFlowNodes(template.nodes));
    setEdges(template.edges.map((edge) => ({ ...edge })));
    setSelectedId(template.nodes[1]?.id ?? template.nodes[0]?.id ?? null);
    setPublished(false);
    setLogs([newRunLog("info", `${template.name} template loaded.`)]);
    recordHistory("Template loaded", template.name);
  }

  function loadInitialWorkflow() {
    const template = flowTemplates.find((item) => item.name === initialTitle);
    if (template) { loadTemplate(template); return; }
    const draft = createRequestWorkflow({ id: initialWorkflowId, title: initialTitle, department, status: "Draft" });
    setWorkflowName(draft.name); setActiveTemplate("Custom workflow"); setNodes(draft.nodes); setEdges(draft.edges);
    setSelectedId(draft.nodes[1]?.id ?? draft.nodes[0]?.id ?? null); setPublished(false);
    setHistory([{ id: `history-${Date.now()}`, time: new Date().toLocaleString(), action: "Workflow draft created", detail: "Department workflow initialized from the request-driven workflow template.", requestId: initialWorkflowId }]);
  }

  function updateNode(id: string, patch: Partial<FlowNode>) {
    if (patch.kind === "trigger" && nodes.some((node) => node.id !== id && node.kind === "trigger")) { onToast("A workflow can have only one trigger."); return; }
    setNodes((current) => current.map((node) => node.id === id ? { ...node, ...patch, status: "idle" } : node));
    setIssues([]);
    setPublished(false);
  }

  function addNode(kind: NodeKind) {
    if (kind === "trigger" && nodes.some((node) => node.kind === "trigger")) { onToast("A workflow can have only one trigger."); return; }
    const node = freshNode(kind, nodes.length);
    setNodes((current) => {
      const updated = [...current, node];
      return updated.length > 6 ? arrangeFlow(updated) : updated;
    });
    setSelectedId(node.id);
    setIssues([]);
    setPublished(false);
    setLogs((current) => [newRunLog("info", `${nodeKinds.find((item) => item.kind === kind)?.label} step added.`), ...current].slice(0, 8));
    recordHistory("Step added", `${nodeKinds.find((item) => item.kind === kind)?.label} step added to the request workflow.`);
  }

  function removeSelectedNode() {
    if (!selectedNode) return;
    if (selectedNode.kind === "trigger") { onToast("The workflow trigger is required and cannot be removed."); return; }
    const id = selectedNode.id;
    setNodes((current) => current.filter((node) => node.id !== id));
    setEdges((current) => current.filter((edge) => edge.source !== id && edge.target !== id));
    setSelectedId(null);
    setIssues([]);
    setPublished(false);
    recordHistory("Step removed", `${selectedNode.title} removed from the workflow.`);
  }

  function connectNodes(sourceId: string, destinationId: string, label = edgeLabel) {
    if (sourceId === destinationId) return;
    if (edges.some((edge) => edge.source === sourceId && edge.target === destinationId)) {
      setLogs((current) => [newRunLog("error", "These two steps are already connected."), ...current].slice(0, 8));
      return;
    }
    const source = nodes.find((node) => node.id === sourceId);
    const destination = nodes.find((node) => node.id === destinationId);
    setEdges((current) => [...current, { id: `edge-${Date.now()}`, source: sourceId, target: destinationId, label: label.trim() || "Next" }]);
    setSelectedId(destinationId);
    setConnectingFromId(null);
    setTargetId("");
    setIssues([]);
    setPublished(false);
    setLogs((current) => [newRunLog("success", `Connection added: ${source?.title} → ${destination?.title}.`), ...current].slice(0, 8));
    recordHistory("Connection added", `${source?.title} → ${destination?.title} (${label.trim() || "Next"}).`);
  }

  function connectSelectedNode() {
    if (selectedNode && targetId) connectNodes(selectedNode.id, targetId);
  }

  function selectFlowNode(id: string) {
    if (connectingFromId && connectingFromId !== id) connectNodes(connectingFromId, id);
    else setSelectedId(id);
  }

  function validateFlow() {
    const nextIssues: string[] = [];
    const triggers = nodes.filter((node) => node.kind === "trigger");
    if (triggers.length !== 1) nextIssues.push(`Workflow needs exactly one trigger; found ${triggers.length}.`);
    const trigger = triggers[0];
    if (trigger) {
      const reachable = new Set<string>([trigger.id]);
      let changed = true;
      while (changed) {
        changed = false;
        edges.forEach((edge) => {
          if (reachable.has(edge.source) && !reachable.has(edge.target)) {
            reachable.add(edge.target);
            changed = true;
          }
        });
      }
      nodes.filter((node) => !reachable.has(node.id)).forEach((node) => nextIssues.push(`${node.title} is not connected to the trigger.`));
    }
    edges.forEach((edge) => {
      if (!nodes.some((node) => node.id === edge.source) || !nodes.some((node) => node.id === edge.target)) {
        nextIssues.push(`Connection ${edge.id} points to a missing step.`);
      }
    });
    setIssues(nextIssues);
    if (nextIssues.length) {
      setNodes((current) => current.map((node) => nextIssues.some((issue) => issue.startsWith(node.title)) ? { ...node, status: "error" } : node));
      setLogs((current) => [newRunLog("error", nextIssues[0]), ...current].slice(0, 8));
      recordHistory("Validation failed", nextIssues[0]);
    } else {
      setNodes((current) => current.map((node) => ({ ...node, status: "idle" })));
      setLogs((current) => [newRunLog("success", "Workflow structure is valid. All steps are reachable."), ...current].slice(0, 8));
      recordHistory("Workflow validated", "All steps are connected to the request trigger.");
    }
    return nextIssues;
  }

  async function runTest() {
    if (running) return;
    const errors = validateFlow();
    if (errors.length) {
      onToast("Test run stopped. See the issue list in the run panel.");
      return;
    }
    const trigger = nodes.find((node) => node.kind === "trigger");
    if (!trigger) return;
    const order: FlowNode[] = [];
    const queue = [trigger.id];
    const visited = new Set<string>();
    while (queue.length) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const node = nodes.find((item) => item.id === id);
      if (node) order.push(node);
      edges.filter((edge) => edge.source === id).forEach((edge) => queue.push(edge.target));
    }
    setRunning(true);
    recordHistory("Test run started", `${order.length} connected steps are being checked in the UI prototype.`);
    setNodes((current) => current.map((node) => ({ ...node, status: "idle" })));
    setIssues([]);
    setLogs((current) => [newRunLog("info", `Test run started · ${order.length} connected steps.`), ...current].slice(0, 8));
    try {
      for (const node of order) {
        setNodes((current) => current.map((item) => item.id === node.id ? { ...item, status: "running" } : item));
        setLogs((current) => [newRunLog("info", `Executing ${node.title}…`), ...current].slice(0, 8));
        await new Promise<void>((resolve) => window.setTimeout(resolve, 420));
        if (node.simulateFailure) {
          const message = `${node.title}: simulated execution failure. Check its owner and integration settings.`;
          setNodes((current) => current.map((item) => item.id === node.id ? { ...item, status: "error" } : item));
          setIssues([message]);
          setLogs((current) => [newRunLog("error", message), ...current].slice(0, 8));
          recordHistory("Test run failed", message);
          onToast(`Test run stopped at “${node.title}”.`);
          return;
        }
        setNodes((current) => current.map((item) => item.id === node.id ? { ...item, status: "success" } : item));
      }
      setLogs((current) => [newRunLog("success", `Test run completed across ${order.length} steps.`), ...current].slice(0, 8));
      recordHistory("Test run completed", `${order.length} connected steps completed in the UI prototype.`);
      onToast("Workflow test run completed.");
    } finally {
      setRunning(false);
    }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const dragHeader = target.closest<HTMLElement>("[data-drag-node]");
    if (dragHeader) {
      const id = dragHeader.dataset.dragNode;
      const node = nodes.find((item) => item.id === id);
      if (!node || target.closest("button,input,select")) return;
      event.preventDefault();
      canvasRef.current?.setPointerCapture(event.pointerId);
      setSelectedId(node.id);
      nodeDragRef.current = { id: node.id, x: event.clientX, y: event.clientY, nodeX: node.x, nodeY: node.y };
      return;
    }
    if (target.closest("[data-flow-node]")) return;
    if (target.closest("[data-edge-id]")) return;
    canvasRef.current?.setPointerCapture(event.pointerId);
    panRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (nodeDragRef.current) {
      const drag = nodeDragRef.current;
      const dx = (event.clientX - drag.x) / scale;
      const dy = (event.clientY - drag.y) / scale;
      setNodes((current) => current.map((node) => node.id === drag.id ? {
        ...node,
        x: Math.max(0, Math.min(FLOW_WIDTH - NODE_WIDTH, drag.nodeX + dx)),
        y: Math.max(0, Math.min(FLOW_HEIGHT - NODE_HEIGHT, drag.nodeY + dy)),
      } : node));
    } else if (panRef.current) {
      const current = panRef.current;
      setPan({ x: current.panX + event.clientX - current.x, y: current.panY + event.clientY - current.y });
    }
  }

  function stopPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (canvasRef.current?.hasPointerCapture(event.pointerId)) canvasRef.current.releasePointerCapture(event.pointerId);
    nodeDragRef.current = null;
    panRef.current = null;
  }

  function zoomBy(amount: number) { setZoom((value) => Math.max(0.55, Math.min(1.8, value + amount))); }
  function fitCanvas() { setZoom(1); setPan({ x: 0, y: 0 }); }
  function autoArrange() {
    setNodes((current) => arrangeFlow(current));
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setLogs((current) => [newRunLog("info", "Workflow steps arranged on the canvas."), ...current].slice(0, 8));
    recordHistory("Canvas arranged", "Workflow steps were arranged on the canvas.");
  }

  function toggleFullscreen() {
    if (!editorRef.current) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void editorRef.current.requestFullscreen();
  }

  function downloadDiagram() {
    const width = Math.max(900, ...nodes.map((node) => node.x + NODE_WIDTH + 60));
    const height = Math.max(520, ...nodes.map((node) => node.y + NODE_HEIGHT + 90));
    const paths = edges.map((edge) => {
      const from = nodes.find((node) => node.id === edge.source); const to = nodes.find((node) => node.id === edge.target);
      if (!from || !to) return "";
      const x1 = from.x + NODE_WIDTH; const y1 = from.y + 40; const x2 = to.x; const y2 = to.y + 40;
      return `<path d="M${x1} ${y1} C${x1 + 55} ${y1},${x2 - 55} ${y2},${x2} ${y2}" fill="none" stroke="#94a3b8" stroke-width="2" marker-end="url(#arrow)"/><text x="${(x1+x2)/2}" y="${(y1+y2)/2-8}" text-anchor="middle" font-size="12" fill="#64748b">${escapeXml(edge.label)}</text>`;
    }).join("");
    const cards = nodes.map((node) => `<g><rect x="${node.x}" y="${node.y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="12" fill="#fff" stroke="${node.kind === "trigger" ? "#ef4444" : "#cbd5e1"}" stroke-width="2"/><text x="${node.x+16}" y="${node.y+34}" font-size="11" fill="#64748b">${escapeXml(node.kind.toUpperCase())}</text><text x="${node.x+16}" y="${node.y+62}" font-size="15" font-weight="700" fill="#0f172a">${escapeXml(node.title)}</text><text x="${node.x+16}" y="${node.y+88}" font-size="11" fill="#64748b">${escapeXml(node.owner)} · ${escapeXml(node.integration)}</text></g>`).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#94a3b8"/></marker></defs><rect width="100%" height="100%" fill="#f8fafc"/><text x="28" y="34" font-family="Arial" font-size="20" font-weight="700" fill="#0f172a">${escapeXml(workflowName)}</text><text x="28" y="56" font-family="Arial" font-size="12" fill="#64748b">${escapeXml(department)} · ${escapeXml(selectedRequest?.id || "Department workflow")}</text>${paths}${cards}</svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${workflowName.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "workflow"}.svg`; anchor.click(); URL.revokeObjectURL(url);
    recordHistory("Diagram downloaded", "Exported the current workflow canvas as an SVG file."); onToast("Workflow diagram downloaded.");
  }

  const nodeIssues = useMemo(() => new Map(nodes.filter((node) => node.status === "error").map((node) => [node.id, issues.find((issue) => issue.startsWith(node.title)) || "Execution failed."])), [nodes, issues]);

  if (showHistory) return <div className="flex h-[calc(100vh-126px)] min-h-[520px] flex-col gap-3 overflow-hidden"><header className="flex shrink-0 items-end justify-between"><div><button onClick={() => setShowHistory(false)} className="mb-2 text-[10px] text-slate-500 hover:text-[#E21521]">← Back to diagram</button><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#E21521]">Workflow record · {department}</p><h1 className="mt-1 text-xl font-semibold">{workflowName} · History</h1><p className="mt-1 text-[10px] text-slate-500">Complete local change, validation and test history for this workflow.</p></div><button onClick={() => setShowHistory(false)} className="btn-secondary h-8">Open diagram</button></header><section className="surface min-h-0 flex-1 overflow-hidden"><div className="grid grid-cols-[180px_190px_minmax(0,1fr)] border-b border-slate-200 bg-slate-50 px-4 py-3 text-[9px] font-semibold uppercase tracking-wide text-slate-500"><span>Date & time</span><span>Activity</span><span>Details</span></div><div className="h-[calc(100%-42px)] overflow-y-auto">{history.length ? history.map((item) => <div key={item.id} className="grid grid-cols-[180px_190px_minmax(0,1fr)] items-center gap-2 border-b border-slate-100 px-4 py-3 text-[10px]"><time className="text-slate-500">{item.time}</time><strong>{item.action}</strong><span className="text-slate-600">{item.detail}</span></div>) : <div className="p-8 text-center text-[10px] text-slate-500">No history has been recorded for this workflow.</div>}</div></section></div>;

  return (
    <div className="flex h-[calc(100vh-126px)] min-h-[520px] flex-col gap-3 overflow-hidden bg-slate-50 p-1">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="mb-2 text-[10px] text-slate-500 hover:text-[#E21521]">← Workflow library</button>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[.16em] text-[#E21521]">Automation design · DSA</p>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{workflowName}</h1>
          <p className="mt-1 text-[11px] text-slate-500">{selectedRequest ? `Request ${selectedRequest.id} · ${selectedRequest.status} · ${selectedRequest.department}` : "Department workflow · saved separately from request workflows"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setShowHistory(true)} className="btn-secondary h-8 text-[10px]"><History size={13}/>History <span className="text-slate-400">{history.length}</span></button>
          <button type="button" onClick={downloadDiagram} className="btn-secondary h-8 text-[10px]"><Download size={13}/>Download diagram</button>
          <button type="button" onClick={onDelete} className="btn-secondary h-8 text-[10px] text-rose-700"><Trash2 size={13}/>Delete</button>
          <button type="button" onClick={() => { setPublished(false); recordHistory("Draft saved", "Saved on this device for the selected request."); onToast("Workflow draft saved on this device."); }} className="btn-secondary h-8 text-[10px]"><Save size={13}/>Save draft</button>
          <button type="button" onClick={() => { const errors = validateFlow(); if (errors.length) { onToast("Fix the workflow issues before publishing."); return; } setPublished(true); recordHistory("Workflow published", "Published in the UI prototype."); onToast("Workflow published in the prototype."); }} className="btn-primary h-8 text-[10px]"><Check size={13}/>{published ? "Published" : "Publish"}</button>
        </div>
      </div>

      <section ref={editorRef} className="surface flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input aria-label="Workflow name" className="field h-8 w-[220px] text-[10px]" value={workflowName} onChange={(event) => { setWorkflowName(event.target.value); onRename(event.target.value); setActiveTemplate("Custom workflow"); setPublished(false); }} onBlur={() => recordHistory("Workflow renamed", workflowName)}/>
            <span className={`inline-flex items-center gap-1 px-2 py-1 text-[9px] font-medium ${published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}><span className={`h-1.5 w-1.5 rounded-full ${published ? "bg-emerald-500" : "bg-amber-500"}`}/>{published ? "Published" : "Draft"}</span>
            <select aria-label="Load workflow template" className="field h-8 w-[190px] text-[10px]" value={flowTemplates.some((item) => item.name === activeTemplate) ? activeTemplate : ""} onChange={(event) => { const template = flowTemplates.find((item) => item.name === event.target.value); if (template) { if (selectedRequest && template.department !== selectedRequest.department) { onToast("Choose a template for the request’s department."); return; } setDepartment(template.department); loadTemplate(template); } }}>
              <option value="">Custom workflow</option>{flowTemplates.map((template) => <option key={template.name} value={template.name}>{template.name}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1">
            <button title="Zoom out" onClick={() => zoomBy(-0.15)} className="grid h-8 w-8 place-items-center border border-slate-200 hover:bg-slate-50"><ZoomOut size={14}/></button>
            <span className="w-10 text-center text-[9px] text-slate-500">{Math.round(zoom * 100)}%</span>
            <button title="Zoom in" onClick={() => zoomBy(0.15)} className="grid h-8 w-8 place-items-center border border-slate-200 hover:bg-slate-50"><ZoomIn size={14}/></button>
            <button title="Fit canvas" onClick={fitCanvas} className="grid h-8 w-8 place-items-center border border-slate-200 hover:bg-slate-50"><RotateCcw size={13}/></button>
            <button title="Arrange workflow" onClick={autoArrange} className="btn-secondary h-8 text-[9px]">Arrange</button>
            <button title="Open diagram fullscreen" onClick={toggleFullscreen} className="grid h-8 w-8 place-items-center border border-slate-200 hover:bg-slate-50"><Maximize2 size={13}/></button>
            <button title="Toggle properties" aria-pressed={showInspector} onClick={() => setShowInspector((value) => !value)} className="grid h-8 w-8 place-items-center border border-slate-200 hover:bg-slate-50"><Settings2 size={14}/></button>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50/70 px-3 py-2">
          {nodeKinds.map(({ kind, label, icon: Icon }) => <button key={kind} type="button" disabled={kind === "trigger" && nodes.some((node) => node.kind === "trigger")} title={kind === "trigger" && nodes.some((node) => node.kind === "trigger") ? "Only one required trigger is allowed" : undefined} onClick={() => addNode(kind)} className="inline-flex h-7 items-center gap-1.5 border border-slate-200 bg-white px-2 text-[9px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"><Plus size={11}/><Icon size={12}/>{label}</button>)}
          <span className="ml-auto hidden items-center gap-1.5 text-[9px] text-slate-400 sm:flex"><MousePointer2 size={12}/>Drag nodes · drag canvas to pan · wheel to zoom</span>
          <div className="ml-auto flex items-center gap-1.5 sm:ml-0"><button type="button" onClick={validateFlow} disabled={running} className="btn-secondary h-7 text-[9px]"><ShieldCheck size={12}/>Validate</button><button type="button" onClick={runTest} disabled={running} className="btn-secondary h-7 text-[9px]">{running ? <LoaderCircle size={12} className="animate-spin"/> : <Play size={12}/>}{running ? "Running…" : "Run test"}</button></div>
        </div>

        <div className="relative flex min-h-0 flex-1">
          <div ref={canvasRef} className="workflow-canvas relative min-w-0 flex-1 touch-none select-none overflow-hidden" onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={stopPointer} onPointerCancel={stopPointer} onWheel={(event) => { event.preventDefault(); zoomBy(event.deltaY > 0 ? -0.08 : 0.08); }}>
            <div className="absolute inset-0" data-canvas-bg="true"/>
            <div className="absolute left-0 top-0" style={{ width: FLOW_WIDTH, height: FLOW_HEIGHT, transform: `translate(${translateX}px,${translateY}px) scale(${scale})`, transformOrigin: "0 0" }}>
              <svg className="pointer-events-none absolute inset-0 overflow-visible" width={FLOW_WIDTH} height={FLOW_HEIGHT} viewBox={`0 0 ${FLOW_WIDTH} ${FLOW_HEIGHT}`} aria-label="Workflow connections">
                <defs><marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#94a3b8"/></marker></defs>
                {edges.map((edge) => {
                  const from = nodes.find((node) => node.id === edge.source);
                  const to = nodes.find((node) => node.id === edge.target);
                  if (!from || !to) return null;
                  const reverse = to.x < from.x;
                  const x1 = reverse ? from.x : from.x + NODE_WIDTH;
                  const y1 = from.y + 32;
                  const x2 = reverse ? to.x + NODE_WIDTH : to.x;
                  const y2 = to.y + 32;
                  const curve = Math.max(44, Math.abs(x2 - x1) * 0.48);
                  const direction = reverse ? -1 : 1;
                  const path = `M ${x1} ${y1} C ${x1 + direction * curve} ${y1}, ${x2 - direction * curve} ${y2}, ${x2} ${y2}`;
                  return <g key={edge.id} data-edge-id={edge.id} className="pointer-events-auto cursor-pointer" onClick={() => setSelectedId(edge.source)}><path d={path} fill="none" stroke={edge.id === "selected" ? "#E21521" : "#8b99ab"} strokeWidth="2.2" markerEnd="url(#flow-arrow)"/><path d={path} fill="none" stroke="transparent" strokeWidth="16"/><g transform={`translate(${(x1 + x2) / 2 - 36},${(y1 + y2) / 2 - 11})`}><rect width="72" height="19" rx="3" fill="var(--flow-edge-label, #ffffff)" stroke="var(--flow-edge-border, #d7dee8)"/><text x="36" y="13" textAnchor="middle" fontSize="9" fill="var(--flow-edge-text, #64748b)">{edge.label || "Next"}</text></g></g>;
                })}
              </svg>
              {nodes.map((node) => {
                const definition = nodeKinds.find((item) => item.kind === node.kind)!;
                const Icon = definition.icon;
                return <article key={node.id} data-flow-node={node.id} onClick={() => selectFlowNode(node.id)} className={`workflow-node workflow-node-${node.kind} absolute ${selectedId === node.id ? "is-selected" : ""} ${node.status === "error" ? "has-error" : ""} ${connectingFromId ? "cursor-crosshair" : ""}`} style={{ left: node.x, top: node.y, width: NODE_WIDTH, height: NODE_HEIGHT }}>
                  <div data-drag-node={node.id} title="Drag to arrange this step" className="workflow-icon-tile relative mx-auto grid h-16 w-16 cursor-grab place-items-center border shadow-sm active:cursor-grabbing"><Icon className="workflow-node-icon" size={25}/><span className={`absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border-2 border-white ${node.status === "success" ? "bg-emerald-500 text-white" : node.status === "error" ? "bg-red-600 text-white" : node.status === "running" ? "bg-blue-600 text-white" : "bg-slate-400 text-white"}`} title={`Execution: ${node.status}`}>{node.status === "success" ? <Check size={10}/> : node.status === "error" ? <AlertTriangle size={10}/> : node.status === "running" ? <LoaderCircle size={10} className="animate-spin"/> : <span className="h-1 w-1 rounded-full bg-white"/>}</span></div>
                  <div className="mt-2 px-1 text-center"><h3 className="truncate text-[11px] font-semibold" title={node.title}>{node.title}</h3><p className="mt-0.5 truncate text-[9px] leading-3 text-slate-500" title={`${node.integration} · ${node.owner}`}>{node.integration} · {node.owner}</p>{nodeIssues.has(node.id) && <p className="mt-1 flex items-center justify-center gap-1 truncate text-[8px] font-semibold text-red-600"><AlertTriangle size={10}/>{nodeIssues.get(node.id)}</p>}</div>
                  <button type="button" aria-label={`Connect into ${node.title}`} title={connectingFromId ? "Click to connect here" : "Choose as connection target"} className="flow-handle flow-handle-in" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); if (connectingFromId && connectingFromId !== node.id) connectNodes(connectingFromId, node.id); else setSelectedId(node.id); }}/>
                  <button type="button" aria-label={`Connect from ${node.title}`} title="Click to start a connection, then choose another step" className="flow-handle flow-handle-out" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); setSelectedId(node.id); setConnectingFromId((current) => current === node.id ? null : node.id); setLogs((current) => [newRunLog("info", `Choose a target step for ${node.title}.`), ...current].slice(0, 8)); }}/>
                </article>;
              })}
            </div>
            {issues.length > 0 && <div className="absolute bottom-3 left-3 z-10 max-w-[min(430px,calc(100%-24px))] border border-rose-200 bg-white/95 p-2.5 shadow-lg"><div className="flex items-center gap-2 text-[9px] font-semibold text-rose-700"><AlertTriangle size={13}/>{issues.length} workflow issue{issues.length === 1 ? "" : "s"}</div><ul className="mt-1 space-y-0.5 text-[9px] text-slate-600">{issues.slice(0, 3).map((issue) => <li key={issue}>· {issue}</li>)}</ul></div>}
            {connectingFromId && <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-2 border border-[#E21521]/20 bg-white/95 px-3 py-1.5 text-[9px] font-medium text-slate-700 shadow"><GitBranch size={12} className="text-[#E21521]"/>Choose a destination step<button type="button" onClick={() => setConnectingFromId(null)} className="ml-1 text-slate-500 underline">Cancel</button></div>}
            <div className="absolute bottom-3 right-3 flex items-center gap-1 border border-slate-200 bg-white/90 px-2 py-1 text-[8px] text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>Department-owned · {department}</div>
          </div>

          {showInspector && <aside className="workflow-inspector absolute inset-y-2 right-2 z-20 flex w-[min(310px,calc(100%-16px))] flex-col border border-slate-200 bg-white shadow-xl xl:static xl:inset-auto xl:z-auto xl:w-[290px] xl:shrink-0 xl:border-0 xl:border-l xl:shadow-none">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 px-3"><div className="flex items-center gap-2 text-[10px] font-semibold"><Settings2 size={13}/>Step settings</div><button title="Close properties" onClick={() => setShowInspector(false)} className="grid h-6 w-6 place-items-center text-slate-500 hover:bg-slate-100"><X size={13}/></button></div>
            {selectedNode ? <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
              <label className="field-label !mb-0">Step name<input className="field mt-1 h-8 text-[10px]" value={selectedNode.title} onChange={(event) => updateNode(selectedNode.id, { title: event.target.value })}/></label>
              <label className="field-label !mb-0">Step type<select disabled={selectedNode.kind === "trigger"} className="field mt-1 h-8 text-[10px] disabled:opacity-60" value={selectedNode.kind} onChange={(event) => updateNode(selectedNode.id, { kind: event.target.value as NodeKind })}>{nodeKinds.map((item) => <option key={item.kind} value={item.kind} disabled={item.kind === "trigger" && nodes.some((node) => node.id !== selectedNode.id && node.kind === "trigger")}>{item.label}</option>)}</select></label>
              <label className="field-label !mb-0">Assigned owner<input className="field mt-1 h-8 text-[10px]" value={selectedNode.owner} onChange={(event) => updateNode(selectedNode.id, { owner: event.target.value })}/></label>
              <label className="field-label !mb-0">Integration / action<input className="field mt-1 h-8 text-[10px]" value={selectedNode.integration} onChange={(event) => updateNode(selectedNode.id, { integration: event.target.value })}/></label>
              <label className="field-label !mb-0">What happens<textarea className="field mt-1 h-14 resize-none py-1.5 text-[9px]" value={selectedNode.detail} onChange={(event) => updateNode(selectedNode.id, { detail: event.target.value })}/></label>
              <label className="flex items-center gap-2 text-[9px] text-slate-600"><input type="checkbox" checked={selectedNode.simulateFailure} onChange={(event) => updateNode(selectedNode.id, { simulateFailure: event.target.checked })} className="accent-[#E21521]"/>Simulate a failure on test</label>
              <div className="space-y-1.5 border-t border-slate-200 pt-2">
                <p className="text-[9px] font-semibold">Connect this step to</p>
                <select aria-label="Choose a connected step" className="field h-8 text-[9px]" value={targetId} onChange={(event) => setTargetId(event.target.value)}><option value="">Choose next step</option>{nodes.filter((node) => node.id !== selectedNode.id).map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}</select>
                <input aria-label="Connection condition" className="field h-8 text-[9px]" value={edgeLabel} onChange={(event) => setEdgeLabel(event.target.value)} placeholder="Condition (e.g. Approved)"/>
                <button type="button" disabled={!targetId} onClick={connectSelectedNode} className="btn-secondary h-7 w-full text-[9px]"><GitBranch size={12}/>Add connection</button>
              </div>
              <div className="flex gap-2 border-t border-slate-200 pt-2"><button type="button" disabled={selectedNode.kind === "trigger"} title={selectedNode.kind === "trigger" ? "The required trigger cannot be deleted" : undefined} onClick={removeSelectedNode} className="btn-secondary h-7 flex-1 text-[9px] text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={12}/>{selectedNode.kind === "trigger" ? "Required trigger" : "Remove step"}</button></div>
            </div> : <div className="p-4 text-[10px] text-slate-500">Select a node to edit its owner, action and connections.</div>}
          </aside>}
        </div>

        <div className="flex h-[126px] shrink-0 flex-col border-t border-slate-200 bg-white/80">
          <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-3">
            <div className="inline-flex items-center gap-1.5 px-2 text-[9px] font-semibold"><Activity size={12}/>Execution & validation <span className="text-[8px] text-slate-400">{logs.length}</span></div>
            <div className="flex items-center gap-3"><button type="button" onClick={() => setShowHistory(true)} className="text-[9px] font-medium text-[#E21521] hover:underline">View full workflow history</button><span className="truncate text-[8px] text-slate-400">Latest {logs.length} events</span></div>
          </div>
          <div className="flex min-h-0 flex-1 flex-wrap content-start gap-x-5 gap-y-1 overflow-hidden px-3 py-2">
            {logs.slice(0, 4).map((log, index) => <div key={`${log.time}-${index}-${log.message}`} className={`flex max-w-full items-center gap-1.5 truncate text-[8px] ${log.tone === "error" ? "text-rose-700" : log.tone === "success" ? "text-emerald-700" : "text-slate-500"}`}><span className="shrink-0 font-mono opacity-70">{log.time}</span>{log.tone === "error" ? <AlertTriangle size={10} className="shrink-0"/> : log.tone === "success" ? <Check size={10} className="shrink-0"/> : <Clock3 size={10} className="shrink-0"/>}<span className="truncate">{log.message}</span></div>)}
            {!logs.length && <span className="text-[9px] text-slate-400">No runs yet. Validate or run a test to see results here.</span>}
          </div>
        </div>
      </section>
    </div>
  );
}
