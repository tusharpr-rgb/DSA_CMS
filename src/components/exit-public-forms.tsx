"use client";

import { useState } from "react";

type EmployeeForm = {
  employee_code: string;
  employee_name: string;
  email: string;
  mobile: string;
  department: string;
  designation: string;
  exit_type: string;
  date_of_joining: string;
  reporting_manager: string;
  resignation_date: string;
  last_working_date: string;
  last_working_time: string;
  reason_for_leaving: string;
  personal_email: string;
  personal_mobile: string;
  contact_address: string;
  feedback: string;
  roles_brief: string;
  suggestions: string;
  emp_handover_to: string;
  emp_client_informed: string;
  emp_fwd_email: string;
  declared: boolean;
};

const emptyForm: EmployeeForm = {
  employee_code: "",
  employee_name: "",
  email: "",
  mobile: "",
  department: "",
  designation: "",
  exit_type: "",
  date_of_joining: "",
  reporting_manager: "",
  resignation_date: "",
  last_working_date: "",
  last_working_time: "",
  reason_for_leaving: "",
  personal_email: "",
  personal_mobile: "",
  contact_address: "",
  feedback: "",
  roles_brief: "",
  suggestions: "",
  emp_handover_to: "",
  emp_client_informed: "",
  emp_fwd_email: "",
  declared: false,
};

const formFields: { key: keyof EmployeeForm; label: string; type?: string; required?: boolean; wide?: boolean }[] = [
  { key: "employee_code", label: "Employee code", required: true },
  { key: "employee_name", label: "Full name", required: true },
  { key: "email", label: "Work email", type: "email", required: true },
  { key: "mobile", label: "Work mobile" },
  { key: "department", label: "Department", required: true },
  { key: "designation", label: "Designation", required: true },
  { key: "exit_type", label: "Exit type", required: true },
  { key: "date_of_joining", label: "Date of joining", type: "date", required: true },
  { key: "reporting_manager", label: "Reporting manager", required: true },
  { key: "resignation_date", label: "Resignation date", type: "date", required: true },
  { key: "last_working_date", label: "Last working date", type: "date", required: true },
  { key: "last_working_time", label: "Last working time", type: "time" },
  { key: "reason_for_leaving", label: "Reason for leaving", required: true },
  { key: "personal_email", label: "Personal email", type: "email", required: true },
  { key: "personal_mobile", label: "Personal mobile", required: true },
  { key: "contact_address", label: "Contact address", wide: true },
  { key: "emp_handover_to", label: "Handover to" },
  { key: "emp_client_informed", label: "Client informed" },
  { key: "emp_fwd_email", label: "Email forwarding to", type: "email" },
  { key: "roles_brief", label: "Key roles and responsibilities", wide: true },
  { key: "feedback", label: "Exit feedback", wide: true },
  { key: "suggestions", label: "Suggestions", wide: true },
];

function EmployeeFields({ value, onChange, disabled = false }: { value: EmployeeForm; onChange: (value: EmployeeForm) => void; disabled?: boolean }) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {formFields.map((field) => <label key={field.key} className={field.wide ? "sm:col-span-2" : ""}>
        <span className="field-label">{field.label}{field.required ? " *" : ""}</span>
        {field.key === "exit_type" ? <select className="field" disabled={disabled} required={field.required} value={value.exit_type} onChange={(event) => onChange({ ...value, exit_type: event.target.value })}>
          <option value="">Choose exit type</option><option>Resignation</option><option>Retirement</option><option>End of contract</option><option>Other</option>
        </select> : field.key === "emp_client_informed" ? <select className="field" disabled={disabled} required={field.required} value={value.emp_client_informed} onChange={(event) => onChange({ ...value, emp_client_informed: event.target.value })}>
          <option value="">Choose answer</option><option value="yes">Yes</option><option value="no">No</option><option value="not_applicable">Not applicable</option>
        </select> : field.wide && ["contact_address", "roles_brief", "feedback", "suggestions"].includes(field.key) ? <textarea className="field min-h-20 py-2" disabled={disabled} required={field.required} maxLength={5000} value={value[field.key] as string} onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}/> : <input className="field" disabled={disabled} required={field.required} type={field.type || "text"} maxLength={field.key === "employee_code" ? 32 : 240} value={value[field.key] as string} onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}/>}
      </label>)}
    </div>
    <label className="mt-4 flex items-start gap-2 text-xs text-slate-600"><input className="mt-0.5" type="checkbox" required disabled={disabled} checked={value.declared} onChange={(event) => onChange({ ...value, declared: event.target.checked })}/><span>I confirm that the information provided is accurate and complete.</span></label>
  </>;
}

async function postJson<T>(path: string, value: unknown): Promise<T> {
  const response = await fetch(`/api/exit/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
    cache: "no-store",
  });
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

export function ExitPublicForm() {
  const [form, setForm] = useState<EmployeeForm>(emptyForm);
  const [result, setResult] = useState<{ reference: string; tracking_pin: string; status: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploadMessage, setUploadMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const submitted = await postJson<{ reference: string; tracking_pin: string; status: string }>("public/exit-requests", form);
      setResult(submitted);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The exit request could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!result || !file) return;
    setBusy(true);
    setError("");
    setUploadMessage("");
    const body = new FormData();
    body.set("pin", result.tracking_pin);
    body.set("file", file);
    try {
      const response = await fetch(`/api/exit/public/exit-requests/${encodeURIComponent(result.reference)}/attachments`, { method: "POST", body, cache: "no-store" });
      const data = await response.json() as { error?: string; name?: string };
      if (!response.ok) throw new Error(data.error || `Upload failed (${response.status}).`);
      setUploadMessage(`${data.name || "Document"} uploaded.`);
      setFile(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The attachment could not be uploaded.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-8">
    <section className="surface mx-auto max-w-4xl p-4 sm:p-7">
      <a href="/" className="text-xs font-medium text-slate-500 hover:text-msi-red">← DSA home</a>
      <p className="mt-5 text-[10px] font-semibold uppercase tracking-widest text-msi-red">Mahavir Shree International</p>
      <h1 className="mt-1 text-2xl font-semibold">Employee Exit & No Dues</h1>
      <p className="mt-2 text-sm text-slate-500">Submit your exit details and keep the tracking PIN to check progress.</p>
      {error && <p role="alert" className="mt-4 border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
      {result ? <div className="mt-5 space-y-4">
        <div className="border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          Request submitted. Save these details; the tracking PIN is shown only once.
          <div className="mt-3 grid gap-2 sm:grid-cols-2"><p><b>Reference:</b> {result.reference}</p><p><b>Tracking PIN:</b> <span className="font-mono text-lg">{result.tracking_pin}</span></p></div>
        </div>
        <p className="text-xs text-slate-600">You can optionally attach a PDF or DOCX supporting document (maximum 10 MB).</p>
        <div className="flex flex-wrap gap-2"><input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] || null)}/><button type="button" className="btn-secondary" disabled={!file || busy} onClick={() => void upload()}>Upload attachment</button></div>
        {uploadMessage && <p role="status" className="text-xs text-emerald-700">{uploadMessage}</p>}
        <a href="/track" className="btn-primary">Track your request</a>
      </div> : <form className="mt-5" onSubmit={(event) => void submit(event)}>
        <EmployeeFields value={form} onChange={setForm}/>
        <button type="submit" className="btn-primary mt-5" disabled={busy}>{busy ? "Submitting…" : "Submit exit request"}</button>
      </form>}
    </section>
  </main>;
}

export function ExitTracker() {
  const [reference, setReference] = useState("");
  const [pin, setPin] = useState("");
  const [tracking, setTracking] = useState<{ reference: string; status: string; last_updated: string; next_action: string; return_reason: string } | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [form, setForm] = useState<EmployeeForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function track(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setTracking(await postJson<{ reference: string; status: string; last_updated: string; next_action: string; return_reason: string }>("public/track", { reference, pin }));
      setCorrecting(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request status could not be loaded.");
      setTracking(null);
    } finally {
      setBusy(false);
    }
  }

  async function resubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tracking) return;
    setBusy(true);
    setError("");
    try {
      await postJson(`public/exit-requests/${encodeURIComponent(tracking.reference)}/resubmit`, { reference: tracking.reference, pin, data: form });
      setTracking({ ...tracking, status: "hr_verification", next_action: "HR verification", return_reason: "", last_updated: new Date().toISOString() });
      setCorrecting(false);
      setMessage("Correction submitted. Your request is back in HR verification.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The correction could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-8">
    <section className="surface mx-auto max-w-4xl p-4 sm:p-7">
      <a href="/exit-form" className="text-xs font-medium text-slate-500 hover:text-msi-red">← Exit form</a>
      <p className="mt-5 text-[10px] font-semibold uppercase tracking-widest text-msi-red">Employee Exit</p>
      <h1 className="mt-1 text-2xl font-semibold">Track your request</h1>
      <form className="mt-5 grid gap-3 sm:grid-cols-3" onSubmit={(event) => void track(event)}>
        <label><span className="field-label">Reference</span><input className="field" required value={reference} onChange={(event) => setReference(event.target.value.toUpperCase())} placeholder="EXIT-2026-0001"/></label>
        <label><span className="field-label">Tracking PIN</span><input className="field" required inputMode="numeric" value={pin} onChange={(event) => setPin(event.target.value)} placeholder="8-digit PIN"/></label>
        <button className="btn-primary self-end" disabled={busy}>{busy ? "Checking…" : "Check status"}</button>
      </form>
      {error && <p role="alert" className="mt-4 border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
      {message && <p role="status" className="mt-4 border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{message}</p>}
      {tracking && <div className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Reference</span><b className="mt-1 block text-sm">{tracking.reference}</b></div>
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Status</span><b className="mt-1 block text-sm capitalize">{tracking.status.replaceAll("_", " ")}</b></div>
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Next step</span><b className="mt-1 block text-sm">{tracking.next_action}</b></div>
        </div>
        {tracking.return_reason && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Correction requested: {tracking.return_reason}</p>}
        {tracking.status === "returned" && <button className="btn-primary" type="button" onClick={() => setCorrecting(!correcting)}>{correcting ? "Close correction form" : "Correct and resubmit"}</button>}
        {correcting && <form onSubmit={(event) => void resubmit(event)}><p className="mb-3 text-xs text-slate-500">Enter the employee details again to resubmit the corrected request.</p><EmployeeFields value={form} onChange={setForm}/><button className="btn-primary mt-4" disabled={busy}>{busy ? "Submitting…" : "Resubmit correction"}</button></form>}
      </div>}
    </section>
  </main>;
}
