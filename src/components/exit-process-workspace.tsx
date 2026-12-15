"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Mail, RefreshCw, Search, Upload, Workflow } from "lucide-react";

type ExitCase = {
  reference: string;
  status: string;
  employee_code: string;
  employee_name: string;
  department: string;
  designation: string;
  last_working_date: string;
  next_action: string;
  employee?: Record<string, unknown>;
  sections?: Record<string, Record<string, unknown>>;
  return_reason?: string;
  attachments?: { id: string; name: string; size_bytes: number; mime_type: string }[];
  audit?: { actor: string; action: string; detail: Record<string, unknown>; created_at: string }[];
};

type EmailTemplate = { event: string; subject: string; body: string };
type EmailDelivery = { id: string; reference: string; event: string; recipient: string; subject: string; status: string; attempts: number; last_error: string; created_at: string };

const sectionFields: Record<string, string[]> = {
  hrver: ["verified", "remarks"],
  mgr: ["status", "pending_duties", "tasks_completed", "handover_completed", "handover_to", "fwd_name", "fwd_email", "client_informed", "details", "tasks", "remarks", "hod_name", "hod_designation", "hod_company", "hod_email", "hod_mobile"],
  it: ["status", "reviewed", "email_revoked", "system_revoked", "drive_revoked", "licences_released", "vpn_revoked", "backup_taken", "remarks"],
  store: ["status", "assets_returned", "tools_returned_choice", "goods_returned_choice", "consumption_sheet_choice", "computer_returned_choice", "asset_return_date", "asset_reason", "asset_reason_other", "asset_handover_to_employee", "handover_by", "handover_to", "verified_by", "asset_acknowledged", "assets", "remarks"],
  fin: ["status", "loan_cleared", "advance_cleared", "reimbursement_cleared", "bank_informed", "insurer_informed", "remarks"],
  hr: ["status", "id_card_choice", "sim_card_choice", "mobile_phone_choice", "vehicle_choice", "business_card_choice", "pf_cit_letter_choice", "gratuity_letter_choice", "experience_letter_choice", "remarks"],
  ap: ["decision", "final_status", "remarks"],
};

const sectionLabels: Record<string, string> = {
  hrver: "HR verification",
  mgr: "Manager clearance",
  it: "IT clearance",
  store: "Asset / Store clearance",
  fin: "Finance clearance",
  hr: "HR & Admin clearance",
  ap: "Final approval",
};

const sectionByStatus: Record<string, string[]> = {
  hr_verification: ["hrver"],
  manager_clearance: ["mgr"],
  departmental: ["it", "store", "fin"],
  hr_clearance: ["hr"],
  final_approval: ["ap"],
};

function labelFor(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/exit/${path}`, { ...init, cache: "no-store" });
  if (!response.ok) {
    const payload = response.headers.get("content-type")?.includes("application/json")
      ? await response.json() as { error?: string }
      : null;
    throw new Error(payload?.error || `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export function ExitProcessWorkspace() {
  const [view, setView] = useState<"cases" | "templates" | "deliveries">("cases");
  const [cases, setCases] = useState<ExitCase[]>([]);
  const [selected, setSelected] = useState<ExitCase | null>(null);
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("");
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [reason, setReason] = useState("");
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateDraft, setTemplateDraft] = useState<EmailTemplate | null>(null);
  const [deliveries, setDeliveries] = useState<EmailDelivery[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadCases(query = search) {
    const rows = await requestJson<ExitCase[]>(`cases?q=${encodeURIComponent(query)}`);
    setCases(rows);
  }

  async function openCase(reference: string) {
    setError("");
    try {
      const item = await requestJson<ExitCase>(`cases/${encodeURIComponent(reference)}`);
      setSelected(item);
      const activeSections = sectionByStatus[item.status] || [];
      setSection(activeSections[0] || "");
      setDraft(item.sections?.[activeSections[0]] || {});
      setReason("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load this exit case.");
    }
  }

  async function loadTemplates() {
    const rows = await requestJson<EmailTemplate[]>("email-templates");
    setTemplates(rows);
    setTemplateDraft(rows[0] || null);
  }

  async function loadDeliveries() {
    setDeliveries(await requestJson<EmailDelivery[]>("email-deliveries"));
  }

  useEffect(() => {
    void loadCases().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Exit cases could not be loaded."));
  }, []);

  useEffect(() => {
    if (view === "templates") void loadTemplates().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Email templates could not be loaded."));
    if (view === "deliveries") void loadDeliveries().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Email delivery history could not be loaded."));
  }, [view]);

  const activeSections = useMemo(() => selected ? sectionByStatus[selected.status] || [] : [], [selected]);

  function chooseSection(value: string) {
    setSection(value);
    setDraft(selected?.sections?.[value] || {});
  }

  async function saveSection(submit: boolean) {
    if (!selected || !section) return;
    const data = { ...draft };
    for (const key of ["tasks", "assets"]) {
      if (typeof data[key] === "string" && data[key]) {
        try {
          data[key] = JSON.parse(data[key] as string);
        } catch {
          setError(`${labelFor(key)} must be valid JSON, with one object per row.`);
          return;
        }
      }
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await requestJson<ExitCase>(`cases/${encodeURIComponent(selected.reference)}/sections/${section}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data, submit }),
      });
      setSelected(updated);
      setMessage(submit ? `${sectionLabels[section]} submitted.` : "Draft saved.");
      await loadCases();
      const next = sectionByStatus[updated.status] || [];
      setSection(next[0] || "");
      setDraft(updated.sections?.[next[0]] || {});
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The clearance could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function applyAction(action: "return" | "reject" | "hold" | "resume") {
    if (!selected) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await requestJson<ExitCase>(`cases/${encodeURIComponent(selected.reference)}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      setSelected(updated);
      const actionLabel = { return: "returned", reject: "rejected", hold: "put on hold", resume: "resumed" }[action];
      setMessage(`Case ${actionLabel}.`);
      setReason("");
      await loadCases();
      setSection((sectionByStatus[updated.status] || [])[0] || "");
      setDraft(updated.sections?.[(sectionByStatus[updated.status] || [])[0]] || {});
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The case action could not be applied.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadAttachment(file: File | undefined) {
    if (!selected || !file) return;
    const form = new FormData();
    form.set("file", file);
    setBusy(true);
    setError("");
    try {
      const updated = await requestJson<{ id: string; name: string }>(`attachments/case/${encodeURIComponent(selected.reference)}`, {
        method: "POST",
        body: form,
      });
      setMessage(`${updated.name} uploaded.`);
      await openCase(selected.reference);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Attachment upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveTemplate() {
    if (!templateDraft) return;
    setBusy(true);
    setError("");
    try {
      const saved = await requestJson<EmailTemplate>(`email-templates/${templateDraft.event}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: templateDraft.subject, body: templateDraft.body }),
      });
      setTemplates((current) => current.map((item) => item.event === saved.event ? saved : item));
      setTemplateDraft(saved);
      setMessage("Email template saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Email template could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-msi-red">HR & Administration · WORKSPACE</p>
          <h1 className="mt-1 text-2xl font-semibold">Exit Process</h1>
          <p className="mt-1 text-sm text-slate-500">Manage employee clearances, official forms, and HR email templates.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn-secondary" href="/exit-form">Public exit form</a>
          <a className="btn-secondary" href="/track">Track request</a>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {([["cases", "Exit cases", Workflow], ["templates", "Email templates", Mail], ["deliveries", "Email delivery", FileText]] as const).map(([key, title, Icon]) => (
          <button key={key} type="button" onClick={() => { setView(key); setSelected(null); setError(""); setMessage(""); }} className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs ${view === key ? "border-msi-red font-semibold text-msi-red" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            <Icon size={14}/>{title}
          </button>
        ))}
      </div>

      {error && <div role="alert" className="border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</div>}
      {message && <div role="status" className="border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</div>}

      {view === "cases" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.5fr)]">
          <section className="surface overflow-hidden">
            <div className="flex gap-2 border-b border-slate-100 p-3">
              <div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input className="field h-9 pl-9 text-xs" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void loadCases(); }} placeholder="Search reference, name or code"/></div>
              <button type="button" className="btn-secondary h-9 px-2" aria-label="Refresh cases" onClick={() => void loadCases()}><RefreshCw size={14}/></button>
            </div>
            <div className="divide-y divide-slate-100">
              {cases.map((item) => <button key={item.reference} type="button" onClick={() => void openCase(item.reference)} className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${selected?.reference === item.reference ? "bg-rose-50/70" : ""}`}>
                <div className="flex items-center justify-between gap-2"><b className="text-xs text-slate-800">{item.employee_name || "Employee request"}</b><span className="text-[9px] text-slate-500">{item.status.replaceAll("_", " ")}</span></div>
                <div className="mt-1 text-[10px] text-slate-500">{item.reference} · {item.employee_code} · {item.department}</div>
                <div className="mt-1 text-[9px] text-slate-400">Next: {item.next_action}</div>
              </button>)}
              {!cases.length && <p className="px-4 py-10 text-center text-xs text-slate-400">No exit cases found.</p>}
            </div>
          </section>

          <section className="surface min-h-[420px] p-4 sm:p-5">
            {!selected && <div className="grid min-h-[380px] place-items-center text-center"><div><Workflow size={25} className="mx-auto text-slate-300"/><p className="mt-3 text-sm font-medium text-slate-600">Select an exit case</p><p className="mt-1 text-xs text-slate-400">The case record, workflow and downloads will appear here.</p></div></div>}
            {selected && <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div><p className="text-[10px] font-semibold uppercase tracking-wider text-msi-red">{selected.reference}</p><h2 className="mt-1 text-lg font-semibold">{selected.employee_name}</h2><p className="mt-1 text-xs text-slate-500">{selected.employee_code} · {selected.department} · {selected.designation}</p></div>
                <div className="flex flex-wrap gap-2">
                  <a className="btn-secondary h-8 text-[10px]" href={`/api/exit/cases/${encodeURIComponent(selected.reference)}/document.pdf`}><Download size={13}/>PDF</a>
                  <a className="btn-secondary h-8 text-[10px]" href={`/api/exit/cases/${encodeURIComponent(selected.reference)}/document.docx`}><Download size={13}/>DOCX</a>
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Status</span><b className="mt-1 block text-xs capitalize text-slate-700">{selected.status.replaceAll("_", " ")}</b></div>
                <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Last working day</span><b className="mt-1 block text-xs text-slate-700">{selected.last_working_date || "—"}</b></div>
                <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Next action</span><b className="mt-1 block text-xs text-slate-700">{selected.next_action}</b></div>
              </div>
              <details className="mt-3 border border-slate-100 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700">Employee details</summary>
                <dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  {Object.entries(selected.employee || {}).filter(([key]) => key !== "declared").map(([key, value]) => <div key={key} className="border-b border-slate-100 pb-2"><dt className="text-[9px] text-slate-400">{labelFor(key)}</dt><dd className="mt-0.5 break-words text-xs text-slate-700">{value === null || value === "" ? "—" : String(value)}</dd></div>)}
                </dl>
              </details>
              {selected.return_reason && selected.status === "returned" && <p className="mt-3 border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Correction requested: {selected.return_reason}</p>}

              {activeSections.length > 0 && selected.status !== "on_hold" && (
                <div className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Clearance form</h3>
                    {activeSections.length > 1 && <select className="field h-8 w-auto text-xs" value={section} onChange={(event) => chooseSection(event.target.value)}>{activeSections.map((item) => <option key={item} value={item}>{sectionLabels[item]}</option>)}</select>}
                    {activeSections.length === 1 && <span className="text-[10px] text-slate-500">{sectionLabels[section]}</span>}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(sectionFields[section] || []).map((key) => {
                      const value = draft[key];
                      const options = key === "status"
                        ? [["", "Choose status"], ["cleared", "Cleared"], ["not_cleared", "Not cleared"]]
                        : key === "asset_reason"
                          ? [["", "Choose reason"], ["Resignation", "Resignation"], ["Handover from one employee to another", "Handover from one employee to another"], ["Other", "Other"]]
                        : key === "reviewed"
                          ? [["", "Choose answer"], ["yes", "Yes"], ["no", "No"]]
                        : key === "verified"
                          ? [["", "Choose decision"], ["yes", "Verified"], ["no", "Not verified"]]
                          : key === "decision"
                            ? [["", "Choose decision"], ["approved", "Approve"], ["rejected", "Reject"]]
                            : ["tasks_completed", "handover_completed", "client_informed", "email_revoked", "system_revoked", "drive_revoked", "licences_released", "vpn_revoked", "backup_taken", "assets_returned", "tools_returned_choice", "goods_returned_choice", "consumption_sheet_choice", "computer_returned_choice", "loan_cleared", "advance_cleared", "reimbursement_cleared", "bank_informed", "insurer_informed", "id_card_choice", "sim_card_choice", "mobile_phone_choice", "vehicle_choice", "business_card_choice", "pf_cit_letter_choice", "gratuity_letter_choice", "experience_letter_choice", "asset_acknowledged"].includes(key)
                              ? [["", "Choose answer"], ["yes", "Yes"], ["no", "No"], ["not_applicable", "Not applicable"]]
                              : null;
                      const fieldLabel = labelFor(key);
                      return <label key={key} className={["remarks", "details", "tasks", "assets"].includes(key) ? "sm:col-span-2" : ""}>
                        <span className="field-label">{fieldLabel}{SECTION_REQUIRED_FIELDS.has(key) ? " *" : ""}</span>
                        {options ? <select className="field" required={SECTION_REQUIRED_FIELDS.has(key)} value={String(value ?? "")} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}>{options.map(([option, label]) => <option key={option} value={option}>{label}</option>)}</select>
                          : ["remarks", "details", "tasks", "assets"].includes(key) ? <textarea className="field min-h-20 py-2" value={Array.isArray(value) || typeof value === "object" ? JSON.stringify(value, null, 2) : String(value ?? "")} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} placeholder={["tasks", "assets"].includes(key) ? '[{"title":"Example","status":"Complete"}]' : ""}/>
                            : <input className="field" type={key === "asset_return_date" ? "date" : "text"} value={String(value ?? "")} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}/>}
                      </label>;
                    })}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => void saveSection(false)}>Save draft</button>
                    <button type="button" className="btn-primary" disabled={busy} onClick={() => void saveSection(true)}>Submit clearance</button>
                  </div>
                </div>
              )}

              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Supporting documents</h3>
                  <label className="btn-secondary h-8 cursor-pointer text-[10px]"><Upload size={13}/>Upload PDF/DOCX<input className="sr-only" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy} onChange={(event) => void uploadAttachment(event.target.files?.[0])}/></label>
                </div>
                <div className="mt-2 divide-y divide-slate-100">
                  {(selected.attachments || []).map((item) => <a key={item.id} href={`/api/exit/attachments/${item.id}/download`} className="flex items-center justify-between gap-2 py-2 text-xs text-slate-600 hover:text-msi-red"><span className="truncate">{item.name}</span><Download size={13}/></a>)}
                  {!selected.attachments?.length && <p className="py-2 text-[10px] text-slate-400">No supporting documents attached.</p>}
                </div>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold">Case actions</h3>
                {selected.status === "on_hold" ? <button type="button" className="btn-primary mt-3" disabled={busy} onClick={() => void applyAction("resume")}>Resume workflow</button> : !["completed", "rejected", "cancelled"].includes(selected.status) && <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input className="field h-9 min-w-[220px] flex-1 text-xs" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason required for hold, return or reject"/>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void applyAction("hold")}>Hold</button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void applyAction("return")}>Return</button>
                  <button type="button" className="btn-secondary text-rose-700" disabled={busy} onClick={() => void applyAction("reject")}>Reject</button>
                </div>}
              </div>
            </>}
          </section>
        </div>
      )}

      {view === "templates" && <section className="surface max-w-4xl p-4 sm:p-6">
        <h2 className="text-sm font-semibold">HR email templates</h2>
        <p className="mt-1 text-xs text-slate-500">Templates are shared by the HRA department. Available placeholders: {"{reference}"}, {"{employee_name}"}, {"{employee_code}"}, {"{status}"}, {"{next_action}"}.</p>
        <label className="field-label mt-4" htmlFor="exit-template-event">Workflow event</label>
        <select id="exit-template-event" className="field max-w-sm" value={templateDraft?.event || ""} onChange={(event) => setTemplateDraft(templates.find((item) => item.event === event.target.value) || null)}>
          {templates.map((item) => <option key={item.event} value={item.event}>{labelFor(item.event)}</option>)}
        </select>
        {templateDraft && <>
          <label className="field-label mt-4" htmlFor="exit-template-subject">Subject</label>
          <input id="exit-template-subject" className="field" value={templateDraft.subject} onChange={(event) => setTemplateDraft({ ...templateDraft, subject: event.target.value })}/>
          <label className="field-label mt-4" htmlFor="exit-template-body">Message</label>
          <textarea id="exit-template-body" className="field min-h-48 py-2" value={templateDraft.body} onChange={(event) => setTemplateDraft({ ...templateDraft, body: event.target.value })}/>
          <button type="button" className="btn-primary mt-4" disabled={busy} onClick={() => void saveTemplate()}>Save template</button>
        </>}
      </section>}

      {view === "deliveries" && <section className="surface overflow-x-auto">
        <div className="flex items-center justify-between border-b border-slate-100 p-4"><div><h2 className="text-sm font-semibold">Email delivery history</h2><p className="mt-1 text-[10px] text-slate-500">Failed or skipped delivery is recorded and remains visible to HR.</p></div><button className="btn-secondary h-8 text-[10px]" onClick={() => void loadDeliveries()}><RefreshCw size={13}/>Refresh</button></div>
        <table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{["Reference", "Event", "Recipient", "Status", "Attempts", "Error"].map((item) => <th key={item} className="px-3 py-2 font-medium">{item}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{deliveries.map((item) => <tr key={item.id}><td className="px-3 py-2">{item.reference || "—"}</td><td className="px-3 py-2">{labelFor(item.event)}</td><td className="px-3 py-2">{item.recipient}</td><td className="px-3 py-2 capitalize">{item.status}</td><td className="px-3 py-2">{item.attempts}</td><td className="max-w-64 truncate px-3 py-2 text-rose-700">{item.last_error}</td></tr>)}</tbody></table>
        {!deliveries.length && <p className="p-8 text-center text-xs text-slate-400">No email deliveries recorded yet.</p>}
      </section>}
    </section>
  );
}

const SECTION_REQUIRED_FIELDS = new Set(["verified", "status", "pending_duties", "tasks_completed", "handover_completed", "reviewed", "assets_returned", "tools_returned_choice", "goods_returned_choice", "consumption_sheet_choice", "computer_returned_choice", "asset_return_date", "asset_reason", "asset_acknowledged", "loan_cleared", "advance_cleared", "reimbursement_cleared", "bank_informed", "insurer_informed", "id_card_choice", "sim_card_choice", "mobile_phone_choice", "vehicle_choice", "business_card_choice", "pf_cit_letter_choice", "gratuity_letter_choice", "experience_letter_choice", "decision", "final_status"]);
