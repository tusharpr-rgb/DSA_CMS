"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, CirclePlus, FileText, Send, Sparkles } from "lucide-react";
import { WorkflowDiagram } from "@/components/workflow-diagram";
import { integrationLabel, integrationOptions, type AutomationDiagram } from "@/lib/automation-diagram";

type Department = { code: string; name: string };
type RequestItem = {
  id: string; reference: string; title: string; request_type: string; description: string; expected_outcome: string; priority: string; status: string; response_note: string; target_date: string | null; created_at: string;
  source_code: string; source_name: string; target_code: string; target_name: string; requester_name: string;
  automation_options?: { integrations?: string[]; currentTools?: string; processSteps?: string } | null;
  diagram?: AutomationDiagram | null; diagram_source?: string; diagram_generated_at?: string | null;
  history: { type: string; note: string; at: string; actor: string | null }[];
  documents: { id: string; name: string; size: number }[];
};
const labels: Record<string, string> = { submitted: "Submitted", accepted: "Accepted", in_progress: "In progress", needs_information: "Needs information", completed: "Completed", rejected: "Declined", cancelled: "Cancelled" };
const templates = [
  { title: "Google Drive document automation", type: "Digital automation", description: "Automate creating folders, moving documents and sharing files in Google Drive for this department's regular work.", outcome: "Connected Google Drive flow with folder structure, naming rules and access control.", integrations: ["google_drive", "google_workspace"] },
  { title: "Excel / Google Sheets register automation", type: "Data or reporting", description: "Replace manual register updates with an automated Excel or Google Sheets workflow including data entry, validation and reports.", outcome: "Automated register with validated entries, status tracking and monthly reports.", integrations: ["excel_sheets", "email_notifications"] },
  { title: "Approval workflow with email notifications", type: "Workflow improvement", description: "Digitize the current approval steps with owners, due dates, email alerts and a searchable history.", outcome: "End-to-end approval workflow with automatic email notification at each step.", integrations: ["email_notifications", "document_generation"] },
  { title: "Connect an external system with API / webhook", type: "System integration", description: "Connect our current software with another system so records move automatically without double entry.", outcome: "Working API / webhook integration with logs and error alerts.", integrations: ["webhook_api", "email_notifications"] },
];

export function DepartmentRequests({ departments, currentDepartmentCode, isPlatformAdmin, canCreate }: { departments: Department[]; currentDepartmentCode: string; isPlatformAdmin: boolean; canCreate: boolean }) {
  const [items, setItems] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [templateTitle, setTemplateTitle] = useState("");
  const [integrations, setIntegrations] = useState<string[]>([]);
  const [regenerating, setRegenerating] = useState("");
  const [diagramError, setDiagramError] = useState("");

  async function load() {
    setLoading(true);
    try { const response = await fetch("/api/department-requests", { cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Requests could not be loaded."); setItems(data); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Requests could not be loaded."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function chooseTemplate(template: typeof templates[number]) {
    setTemplateTitle(template.title);
    setIntegrations(template.integrations);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = event.currentTarget; const data = new FormData(form);
    try {
      const response = await fetch("/api/department-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        sourceCode: currentDepartmentCode, targetCode: data.get("targetCode"), requestType: data.get("requestType"), title: data.get("title"), description: data.get("description"),
        expectedOutcome: data.get("expectedOutcome"), priority: data.get("priority"), targetDate: data.get("targetDate"),
        integrations, currentTools: data.get("currentTools"), processSteps: data.get("processSteps"),
      }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Request could not be submitted.");
      const files = data.getAll("documents").filter((file): file is File => file instanceof File && file.size > 0);
      if (files.length) { const upload = new FormData(); files.forEach((file) => upload.append("files", file)); const attached = await fetch(`/api/department-requests/${result.id}/documents`, { method: "POST", body: upload }); const uploadResult = await attached.json(); if (!attached.ok) throw new Error(uploadResult.error || "Request was created, but attachments could not be uploaded."); }
      form.reset(); setTemplateTitle(""); setIntegrations([]); setCreating(false);
      setNotice(`${result.reference} sent to ${result.target_name}. ${result.notified || 0} DSA user(s) notified${result.diagram ? ", workflow diagram generated" : ""}.`);
      await load();
      window.setTimeout(() => setNotice(""), 7000);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Request could not be submitted."); }
    finally { setBusy(false); }
  }

  async function update(item: RequestItem, status: string) {
    setError("");
    const note = window.prompt("Add a short update for the requesting department:", item.response_note || "");
    if (note === null) return;
    const response = await fetch(`/api/department-requests/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, note }) });
    const result = await response.json(); if (!response.ok) { setError(result.error || "Request could not be updated."); return; }
    setNotice(`${item.reference} updated.`); await load(); window.setTimeout(() => setNotice(""), 5000);
  }

  async function regenerate(item: RequestItem) {
    setRegenerating(item.id); setDiagramError("");
    try {
      const response = await fetch(`/api/department-requests/${item.id}/diagram`, { method: "POST" });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Diagram could not be generated.");
      setNotice(`${item.reference}: workflow diagram regenerated (${result.diagram_source === "gemini" ? "Gemini AI" : "template"}).`);
      await load(); window.setTimeout(() => setNotice(""), 5000);
    } catch (reason) { setDiagramError(reason instanceof Error ? reason.message : "Diagram could not be generated."); }
    finally { setRegenerating(""); }
  }

  const source = departments.find((item) => item.code === currentDepartmentCode)?.name || currentDepartmentCode;
  const targetChoices = departments.filter((item) => item.code !== currentDepartmentCode);
  const selectedTemplate = templates.find((item) => item.title === templateTitle);
  return <>
    <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="mb-1 text-[10px] font-semibold uppercase tracking-[.14em] text-msi-red">{isPlatformAdmin ? "Company wide" : `${currentDepartmentCode} · ${source}`}</p><h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Department requests</h1><p className="mt-1 text-sm text-slate-500">Ask DSA to automate your department&apos;s work. Select tools like Google Drive, Excel and email, and a workflow diagram is generated automatically.</p></div>{canCreate && <button className="btn-primary" onClick={() => { setCreating(!creating); setError(""); }}><CirclePlus size={15}/>{creating ? "Close request form" : "Request DSA automation"}</button>}</div>
    {(notice || error || diagramError) && <div role={error || diagramError ? "alert" : "status"} className={`fixed right-4 top-4 z-[95] flex w-[min(400px,calc(100vw-2rem))] items-start gap-3 border bg-white px-4 py-3 text-sm shadow-xl ${error || diagramError ? "border-rose-200 text-rose-700" : "border-emerald-200 text-emerald-700"}`}>
      {notice && !error && !diagramError && <Check size={15} className="mt-0.5 shrink-0"/>}
      <span className="min-w-0 flex-1 leading-5">{error || diagramError || notice}</span>
      <button type="button" aria-label="Close popup" className="shrink-0" onClick={() => { setError(""); setNotice(""); setDiagramError(""); }}>✕</button>
    </div>}
    {creating && <section className="surface mb-4 p-4 sm:p-5">
      <div className="mb-4"><h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={15} className="text-msi-red"/>Request DSA automation</h2><p className="mt-1 text-[11px] text-slate-500">Your request goes to the DSA admin inbox with notification and email. It is not auto-assigned: the DSA admin reviews it and builds the workflow from the generated diagram.</p></div>
      <div className="mb-4 flex flex-wrap gap-2">{templates.map((template) => <button key={template.title} type="button" onClick={() => chooseTemplate(template)} className={`btn-secondary text-[11px] ${templateTitle === template.title ? "border-msi-red text-msi-red" : ""}`}>{template.title}</button>)}</div>
      <form key={templateTitle || "blank"} onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div><label className="field-label" htmlFor="request-title">Request title</label><input id="request-title" name="title" className="field" defaultValue={selectedTemplate?.title || ""} maxLength={180} required/></div>
        <div><label className="field-label" htmlFor="request-type">Request type</label><select id="request-type" name="requestType" className="field" defaultValue={selectedTemplate?.type || "Digital automation"}><option>Digital automation</option><option>Workflow improvement</option><option>System integration</option><option>Data or reporting</option><option>Other department support</option></select></div>
        <div><label className="field-label" htmlFor="request-target">Send to</label><select id="request-target" name="targetCode" className="field" defaultValue={targetChoices.some((item) => item.code === "DSA") ? "DSA" : ""} required><option value="" disabled>Choose destination department</option>{targetChoices.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></div>
        <div><label className="field-label" htmlFor="request-priority">Priority</label><select id="request-priority" name="priority" className="field"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="critical">Critical</option></select></div>
        <div className="sm:col-span-2"><label className="field-label" htmlFor="request-description">What work should be automated? (current problem)</label><textarea id="request-description" name="description" className="field min-h-20 py-2" defaultValue={selectedTemplate?.description || ""} maxLength={8000}/></div>
        <div className="sm:col-span-2"><label className="field-label" htmlFor="request-outcome">Expected outcome</label><textarea id="request-outcome" name="expectedOutcome" className="field min-h-16 py-2" defaultValue={selectedTemplate?.outcome || ""} maxLength={3000}/></div>
        <div className="sm:col-span-2"><span className="field-label">Connect tools / automation options</span><div className="mt-1 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{integrationOptions.map((option) => { const checked = integrations.includes(option.key); return <label key={option.key} className={`flex cursor-pointer items-start gap-2 border p-2.5 ${checked ? "border-msi-red bg-rose-50/50" : "border-slate-200 bg-white"}`}><input type="checkbox" checked={checked} onChange={() => setIntegrations((current) => checked ? current.filter((item) => item !== option.key) : [...current, option.key])} className="mt-0.5 accent-[#d71920]"/><span><b className="block text-[11px] text-slate-800">{option.label}</b><span className="block text-[9px] leading-4 text-slate-500">{option.description}</span></span></label>; })}</div></div>
        <div><label className="field-label" htmlFor="request-tools">Current tools / software used</label><input id="request-tools" name="currentTools" className="field" maxLength={1000} placeholder="e.g. Excel files, Google Drive, email, Odoo"/></div>
        <div><label className="field-label" htmlFor="request-date">Target date (optional)</label><input id="request-date" name="targetDate" type="date" className="field"/></div>
        <div className="sm:col-span-2"><label className="field-label" htmlFor="request-steps">How is this work done today? (one step per line)</label><textarea id="request-steps" name="processSteps" className="field min-h-24 py-2" maxLength={6000} placeholder={"1. Department prepares details in Excel\n2. Head checks and approves by email\n3. File is saved in shared Drive folder\n4. Report is sent to management"} /></div>
        <div className="sm:col-span-2"><label className="field-label" htmlFor="request-files">Attachments (optional, max 10 MB each)</label><input id="request-files" name="documents" type="file" multiple className="field h-auto py-2 text-[11px]"/></div>
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><p className="text-[10px] text-slate-500">A workflow diagram (Gemini AI when configured, otherwise a built-in template) is added to the request automatically.</p><div className="flex gap-2"><button type="button" onClick={() => setCreating(false)} className="btn-secondary">Cancel</button><button className="btn-primary" disabled={busy}>{busy ? "Submitting…" : <><Send size={13}/> Send request to DSA</>}</button></div></div>
      </form>
    </section>}
    <section className="surface">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 sm:px-5"><div><h2 className="text-sm font-semibold">{isPlatformAdmin ? "All department requests" : "Requests involving your department"}</h2><p className="mt-1 text-[11px] text-slate-500">{items.length} record{items.length === 1 ? "" : "s"} · Workflow diagrams are stored with each request and updates are audited.</p></div><FileText size={17} className="text-slate-400"/></div>
      {loading ? <p className="px-5 py-12 text-center text-xs text-slate-400">Loading requests…</p> : !items.length ? <div className="px-5 py-14 text-center"><div className="mx-auto grid h-10 w-10 place-items-center bg-slate-100 text-slate-500"><FileText size={17}/></div><p className="mt-3 text-sm font-medium text-slate-700">No department requests yet</p><p className="mt-1 text-xs text-slate-400">A request sent to DSA will show here with its status and generated workflow diagram.</p></div> : <div className="divide-y divide-slate-100">{items.map((item) => {
        const incoming = item.target_code === currentDepartmentCode || isPlatformAdmin;
        const canRespond = (isPlatformAdmin || item.target_code === currentDepartmentCode) && !["completed", "rejected", "cancelled"].includes(item.status);
        const canDiagram = (isPlatformAdmin || (item.target_code === currentDepartmentCode && (currentDepartmentCode === "DSA" || isPlatformAdmin))) && Boolean(item.diagram || item.automation_options);
        const options = item.automation_options || {};
        return <article key={item.id} className="p-4 sm:px-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row"><div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400"><span>{item.reference}</span><span>·</span><span>{item.request_type}</span><span>·</span><span className="uppercase">{item.priority}</span></div>
            <h3 className="mt-1 text-sm font-semibold text-slate-800">{item.title}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500"><span className="inline-flex items-center gap-1">{incoming ? <ArrowDownLeft size={12}/> : <ArrowUpRight size={12}/>} {item.source_name} → {item.target_name}</span><span>·</span><span>{item.requester_name}</span>{item.target_date && <><span>·</span><span>Target {String(item.target_date).slice(0, 10)}</span></>}</div>
          </div><span className={`h-fit border px-2.5 py-1 text-[10px] font-medium ${item.status === "completed" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : item.status === "rejected" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{labels[item.status] || item.status}</span></div>
          {item.description && <p className="mt-3 max-w-4xl whitespace-pre-wrap text-xs leading-5 text-slate-600">{item.description}</p>}
          {item.expected_outcome && <p className="mt-2 text-[11px] text-slate-500"><b className="font-semibold text-slate-700">Expected:</b> {item.expected_outcome}</p>}
          {(options.integrations?.length || options.currentTools || options.processSteps) ? <div className="mt-3 grid gap-2 border border-slate-100 bg-slate-50/60 p-3 text-[10px] text-slate-600">
            {options.integrations && options.integrations.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><b className="text-[9px] uppercase tracking-wide text-slate-400">Connect / automate</b>{options.integrations.map((key) => <span key={key} className="border border-emerald-200 bg-white px-2 py-0.5 text-[9px] font-medium text-emerald-700">{integrationLabel(key)}</span>)}</div>}
            {options.currentTools && <div><b className="text-[9px] uppercase tracking-wide text-slate-400">Current tools: </b>{options.currentTools}</div>}
            {options.processSteps && <details><summary className="cursor-pointer text-[10px] font-medium text-slate-500">How the work is done today</summary><p className="mt-1.5 whitespace-pre-wrap leading-5">{options.processSteps}</p></details>}
          </div> : null}
          {item.diagram && <WorkflowDiagram diagram={item.diagram} source={item.diagram_source} generatedAt={item.diagram_generated_at || undefined} onRegenerate={canDiagram ? () => void regenerate(item) : undefined} busy={regenerating === item.id}/>}
          {item.response_note && <p className="mt-2 border-l-2 border-slate-200 pl-3 text-[11px] text-slate-500"><b className="font-medium text-slate-700">Latest response:</b> {item.response_note}</p>}
          {item.documents?.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{item.documents.map((doc) => <a key={doc.id} className="btn-secondary h-8 text-[10px]" href={`/api/department-requests/${item.id}/documents/${doc.id}`}>{doc.name}</a>)}</div>}
          {item.history?.length > 0 && <details className="mt-3 border-t border-slate-100 pt-2"><summary className="cursor-pointer text-[10px] font-medium text-slate-500">Request history · {item.history.length} updates</summary><div className="mt-2 space-y-2">{item.history.map((event, index) => <div key={`${event.at}-${index}`} className="flex gap-2 text-[10px] text-slate-500"><span className="shrink-0 text-slate-400">{new Date(event.at).toLocaleString()}</span><span>{event.actor || "System"}: {event.note || labels[event.type] || event.type}</span></div>)}</div></details>}
          <div className="mt-3 flex flex-wrap gap-2">
            {canRespond && (item.status === "submitted" ? [["accepted", "Accept"], ["needs_information", "Ask for information"], ["rejected", "Decline"]] : [["in_progress", "Mark in progress"], ["needs_information", "Ask for information"], ["completed", "Complete"]]).map(([status, label]) => <button key={status} onClick={() => void update(item, status)} className={status === "completed" ? "btn-primary h-8 text-[10px]" : "btn-secondary h-8 text-[10px]"}>{label}</button>)}
          </div>
        </article>;
      })}</div>}
    </section>
  </>;
}
