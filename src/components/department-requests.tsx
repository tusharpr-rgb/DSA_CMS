"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, CirclePlus, FileText, Send } from "lucide-react";

type Department = { code: string; name: string };
type RequestItem = { id: string; reference: string; title: string; request_type: string; description: string; expected_outcome: string; priority: string; status: string; response_note: string; target_date: string | null; created_at: string; source_code: string; source_name: string; target_code: string; target_name: string; requester_name: string; history: { type: string; note: string; at: string; actor: string | null }[]; documents: {id:string;name:string;size:number}[] };
const labels: Record<string, string> = { submitted: "Submitted", accepted: "Accepted", in_progress: "In progress", needs_information: "Needs information", completed: "Completed", rejected: "Declined", cancelled: "Cancelled" };
const templates = [
  { title: "Digitize the employee exit process", type: "Digital automation", description: "Review the current employee separation process and propose a secure, trackable digital workflow with department hand-offs.", outcome: "A scoped workflow proposal with steps, owners, approvals, records and implementation estimate." },
  { title: "Create an HR task management workflow", type: "Workflow improvement", description: "Set up a single HR work intake and tracking flow with owners, due dates, review stages and an activity history.", outcome: "A usable HR workflow with role based access, searchable work and management visibility." },
];

export function DepartmentRequests({ departments, currentDepartmentCode, isPlatformAdmin, canCreate }: { departments: Department[]; currentDepartmentCode: string; isPlatformAdmin: boolean; canCreate: boolean }) {
  const [items, setItems] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [templateTitle, setTemplateTitle] = useState("");

  async function load() {
    setLoading(true);
    try { const response = await fetch("/api/department-requests"); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Requests could not be loaded."); setItems(data); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Requests could not be loaded."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = event.currentTarget; const data = new FormData(form);
    try {
      const response = await fetch("/api/department-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceCode: currentDepartmentCode, targetCode: data.get("targetCode"), requestType: data.get("requestType"), title: data.get("title"), description: data.get("description"), expectedOutcome: data.get("expectedOutcome"), priority: data.get("priority"), targetDate: data.get("targetDate") }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Request could not be submitted.");
      const files = data.getAll("documents").filter((file): file is File => file instanceof File && file.size > 0);
      if (files.length) { const upload = new FormData(); files.forEach((file) => upload.append("files", file)); const attached = await fetch(`/api/department-requests/${result.id}/documents`, {method:"POST",body:upload}); const uploadResult = await attached.json(); if (!attached.ok) throw new Error(uploadResult.error || "Request was created, but attachments could not be uploaded."); }
      form.reset(); setTemplateTitle(""); setCreating(false); setNotice(`${result.reference} sent to ${result.target_name}.`); await load();
      window.setTimeout(() => setNotice(""), 5000);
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

  const source = departments.find((item) => item.code === currentDepartmentCode)?.name || currentDepartmentCode;
  const targetChoices = departments.filter((item) => item.code !== currentDepartmentCode);
  return <>
    <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="mb-1 text-[10px] font-semibold uppercase tracking-[.14em] text-msi-red">{isPlatformAdmin ? "Company wide" : `${currentDepartmentCode} · ${source}`}</p><h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Department requests</h1><p className="mt-1 text-sm text-slate-500">Send work to another department and follow its response in one place.</p></div>{canCreate && <button className="btn-primary" onClick={() => { setCreating(!creating); setError(""); }}><CirclePlus size={15}/>{creating ? "Close request form" : "New request"}</button>}</div>
    {notice && <div role="status" className="mb-4 flex items-center gap-2 border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800"><Check size={14}/>{notice}</div>}
    {error && <p role="alert" className="mb-4 border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">{error}</p>}
    {creating && <section className="surface mb-4 p-4 sm:p-5"><div className="mb-4"><h2 className="text-sm font-semibold">Send a department request</h2><p className="mt-1 text-[11px] text-slate-500">The destination department sees this request in its incoming queue. Other departments do not see its details.</p></div>
      {currentDepartmentCode === "HRA" && <div className="mb-4 flex flex-wrap gap-2">{templates.map((template) => <button key={template.title} type="button" onClick={() => setTemplateTitle(template.title)} className={`btn-secondary text-[11px] ${templateTitle === template.title ? "border-msi-red text-msi-red" : ""}`}>{template.title}</button>)}</div>}
      <form key={templateTitle || "blank"} onSubmit={submit} className="grid gap-3 sm:grid-cols-2"><div><label className="field-label" htmlFor="request-title">Request title</label><input id="request-title" name="title" className="field" defaultValue={templates.find((item) => item.title === templateTitle)?.title || ""} maxLength={180} required/></div><div><label className="field-label" htmlFor="request-type">Request type</label><select id="request-type" name="requestType" className="field" defaultValue={templates.find((item) => item.title === templateTitle)?.type || "Digital automation"}><option>Digital automation</option><option>Workflow improvement</option><option>System integration</option><option>Data or reporting</option><option>Other department support</option></select></div><div><label className="field-label" htmlFor="request-target">Send to</label><select id="request-target" name="targetCode" className="field" defaultValue={currentDepartmentCode === "HRA" && targetChoices.some((item) => item.code === "DSA") ? "DSA" : ""} required><option value="" disabled>Choose destination department</option>{targetChoices.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></div><div><label className="field-label" htmlFor="request-priority">Priority</label><select id="request-priority" name="priority" className="field"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="critical">Critical</option></select></div><div className="sm:col-span-2"><label className="field-label" htmlFor="request-description">What needs to change?</label><textarea id="request-description" name="description" className="field min-h-20 py-2" defaultValue={templates.find((item) => item.title === templateTitle)?.description || ""} maxLength={8000}/></div><div className="sm:col-span-2"><label className="field-label" htmlFor="request-outcome">Expected outcome</label><textarea id="request-outcome" name="expectedOutcome" className="field min-h-16 py-2" defaultValue={templates.find((item) => item.title === templateTitle)?.outcome || ""} maxLength={3000}/></div><div><label className="field-label" htmlFor="request-date">Requested target date</label><input id="request-date" name="targetDate" type="date" className="field"/></div><div><label className="field-label" htmlFor="request-documents">Supporting documents</label><input id="request-documents" name="documents" type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg" className="field h-auto py-2"/><p className="mt-1 text-[10px] text-slate-400">Up to 5 files, 10 MB each.</p></div><div className="flex items-end justify-end sm:col-span-2"><button disabled={busy} className="btn-primary w-full sm:w-auto"><Send size={14}/>{busy ? "Sending…" : "Submit request"}</button></div></form>
    </section>}
    <section className="surface"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 sm:px-5"><div><h2 className="text-sm font-semibold">{isPlatformAdmin ? "All department requests" : "Requests involving your department"}</h2><p className="mt-1 text-[11px] text-slate-500">{items.length} record{items.length === 1 ? "" : "s"} · Updates are recorded in the audit history.</p></div><FileText size={17} className="text-slate-400"/></div>
      {loading ? <p className="px-5 py-12 text-center text-xs text-slate-400">Loading requests…</p> : !items.length ? <div className="px-5 py-14 text-center"><div className="mx-auto grid h-10 w-10 place-items-center bg-slate-100 text-slate-500"><FileText size={17}/></div><p className="mt-3 text-sm font-medium text-slate-700">No department requests yet</p><p className="mt-1 text-xs text-slate-400">A request sent to another department will show here along with its status.</p></div> : <div className="divide-y divide-slate-100">{items.map((item) => { const incoming = item.target_code === currentDepartmentCode || isPlatformAdmin; const canRespond = (isPlatformAdmin || item.target_code === currentDepartmentCode) && !["completed", "rejected", "cancelled"].includes(item.status); return <article key={item.id} className="p-4 sm:px-5"><div className="flex flex-col justify-between gap-3 sm:flex-row"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400"><span>{item.reference}</span><span>·</span><span>{item.request_type}</span><span>·</span><span className="uppercase">{item.priority}</span></div><h3 className="mt-1 text-sm font-semibold text-slate-800">{item.title}</h3><div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500"><span className="inline-flex items-center gap-1">{incoming ? <ArrowDownLeft size={12}/> : <ArrowUpRight size={12}/>} {item.source_name} → {item.target_name}</span><span>·</span><span>{item.requester_name}</span>{item.target_date && <><span>·</span><span>Target {String(item.target_date).slice(0,10)}</span></>}</div></div><span className={`h-fit border px-2.5 py-1 text-[10px] font-medium ${item.status === "completed" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : item.status === "rejected" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{labels[item.status] || item.status}</span></div>
        {item.description && <p className="mt-3 max-w-4xl whitespace-pre-wrap text-xs leading-5 text-slate-600">{item.description}</p>}{item.expected_outcome && <p className="mt-2 text-[11px] text-slate-500"><b className="font-semibold text-slate-700">Expected:</b> {item.expected_outcome}</p>}{item.response_note && <p className="mt-2 border-l-2 border-slate-200 pl-3 text-[11px] text-slate-500"><b className="font-medium text-slate-700">Latest response:</b> {item.response_note}</p>}{item.documents?.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{item.documents.map((doc) => <a key={doc.id} className="btn-secondary h-8 text-[10px]" href={`/api/department-requests/${item.id}/documents/${doc.id}`}>{doc.name}</a>)}</div>}
        {item.history?.length > 0 && <details className="mt-3 border-t border-slate-100 pt-2"><summary className="cursor-pointer text-[10px] font-medium text-slate-500">Request history · {item.history.length} updates</summary><div className="mt-2 space-y-2">{item.history.map((event, index) => <div key={`${event.at}-${index}`} className="flex gap-2 text-[10px] text-slate-500"><span className="shrink-0 text-slate-400">{new Date(event.at).toLocaleString()}</span><span>{event.actor || "System"}: {event.note || labels[event.type] || event.type}</span></div>)}</div></details>}
        {canRespond && <div className="mt-3 flex flex-wrap gap-2">{(item.status === "submitted" ? [["accepted", "Accept"], ["needs_information", "Ask for information"], ["rejected", "Decline"]] : [["in_progress", "Mark in progress"], ["needs_information", "Ask for information"], ["completed", "Complete"]]).map(([status, label]) => <button key={status} onClick={() => void update(item, status)} className={status === "completed" ? "btn-primary h-8 text-[10px]" : "btn-secondary h-8 text-[10px]"}>{label}</button>)}</div>}
      </article>; })}</div>}
    </section>
  </>;
}
