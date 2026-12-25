"use client";

import { useEffect, useMemo, useState } from "react";

export type EmployeeForm = {
  employee_code: string;
  employee_name: string;
  email: string;
  mobile: string;
  department: string;
  designation: string;
  exit_type: string;
  exit_type_other: string;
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
  emp_fwd_name: string;
  emp_client_informed: string;
  emp_fwd_email: string;
  asset_return_date: string;
  asset_reason: string;
  asset_reason_other: string;
  asset_handover_to_employee: string;
  asset_acknowledged: boolean;
  declared: boolean;
  invitation_token: string;
};

export const emptyForm: EmployeeForm = {
  employee_code: "",
  employee_name: "",
  email: "",
  mobile: "",
  department: "",
  designation: "",
  exit_type: "",
  exit_type_other: "",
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
  emp_fwd_name: "",
  emp_client_informed: "",
  emp_fwd_email: "",
  asset_return_date: "",
  asset_reason: "",
  asset_reason_other: "",
  asset_handover_to_employee: "",
  asset_acknowledged: false,
  declared: false,
  invitation_token: "",
};

export const EMPLOYEE_DEPARTMENTS = [
  "HR & Administration", "Finance", "Engineering & Design", "Projects (Execution)", "Supply Chain",
  "Business Development & Commercial", "PMO", "Digital Systems & Automation", "Legal & Contracts", "Service, O&M & AMC",
];
const EXIT_TYPES = ["Resignation", "Retirement", "End of contract", "Other"];
const REASONS = ["Career opportunity", "Personal reasons", "Relocation", "Retirement", "Other"];
const CLIENT_INFORMED = [["", "Choose answer"], ["yes", "Yes"], ["no", "No"], ["not_applicable", "Not applicable"]];
const ASSET_REASONS = [["", "Choose reason"], ["Resignation", "Resignation"], ["Handover from one employee to another", "Handover from one employee to another"], ["Other", "Other"]];

type ManagerOption = { full_name: string; department: string; designation: string; email: string };

function Field({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: React.ReactNode }) {
  return <label className={wide ? "sm:col-span-2" : ""}><span className="field-label">{label}{required ? " *" : ""}</span>{children}</label>;
}

export function EmployeeFields({ value, onChange, disabled = false }: { value: EmployeeForm; onChange: (value: EmployeeForm) => void; disabled?: boolean }) {
  const [managers, setManagers] = useState<ManagerOption[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/exit/public/reporting-managers?department=${encodeURIComponent(value.department || "")}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: ManagerOption[]) => {
        if (cancelled || !Array.isArray(rows)) return;
        setManagers(rows);
        if (!value.reporting_manager && rows.length === 1) onChange({ ...value, reporting_manager: rows[0].full_name });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.department]);

  const set = (patch: Partial<EmployeeForm>) => onChange({ ...value, ...patch });
  const managerInList = managers.some((item) => item.full_name === value.reporting_manager);

  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name" required><input className="field" disabled={disabled} required maxLength={160} value={value.employee_name} onChange={(event) => set({ employee_name: event.target.value })} /></Field>
      <Field label="Employee code" required><input className="field" disabled={disabled} required maxLength={32} value={value.employee_code} onChange={(event) => set({ employee_code: event.target.value })} /></Field>
      <Field label="Department" required><select className="field" disabled={disabled} required value={value.department} onChange={(event) => set({ department: event.target.value })}><option value="">Choose department</option>{EMPLOYEE_DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Designation" required><input className="field" disabled={disabled} required maxLength={120} value={value.designation} onChange={(event) => set({ designation: event.target.value })} /></Field>
      <Field label="Personal email" required><input className="field" disabled={disabled} required type="email" maxLength={190} value={value.personal_email} onChange={(event) => set({ personal_email: event.target.value })} /></Field>
      <Field label="Personal mobile" required><input className="field" disabled={disabled} required maxLength={40} value={value.personal_mobile} onChange={(event) => set({ personal_mobile: event.target.value })} /></Field>
      <Field label="Contact address" required wide><input className="field" disabled={disabled} required maxLength={240} value={value.contact_address} onChange={(event) => set({ contact_address: event.target.value })} /></Field>
      <Field label="Date of joining" required><input className="field" disabled={disabled} required type="date" value={value.date_of_joining} onChange={(event) => set({ date_of_joining: event.target.value })} /></Field>
      <Field label="Reporting manager" required>
        <select className="field" disabled={disabled} required value={value.reporting_manager} onChange={(event) => set({ reporting_manager: event.target.value })}>
          <option value="">Choose reporting manager</option>
          {value.reporting_manager && !managerInList && <option value={value.reporting_manager}>{value.reporting_manager}</option>}
          {managers.map((item) => <option key={`${item.email}-${item.full_name}`} value={item.full_name}>{item.full_name} · {item.designation}</option>)}
        </select>
      </Field>
      <Field label="Exit type" required>
        <select className="field" disabled={disabled} required value={value.exit_type} onChange={(event) => set({ exit_type: event.target.value })}>
          <option value="">Choose exit type</option>{EXIT_TYPES.map((item) => <option key={item}>{item}</option>)}
        </select>
      </Field>
      {value.exit_type === "Other" && <Field label="Specify exit type" required><input className="field" disabled={disabled} required maxLength={120} value={value.exit_type_other} onChange={(event) => set({ exit_type_other: event.target.value })} /></Field>}
      <Field label="Resignation date" required><input className="field" disabled={disabled} required type="date" value={value.resignation_date} onChange={(event) => set({ resignation_date: event.target.value })} /></Field>
      <Field label="Last working date" required><input className="field" disabled={disabled} required type="date" value={value.last_working_date} onChange={(event) => set({ last_working_date: event.target.value })} /></Field>
      <Field label="Reason for leaving" required>
        <select className="field" disabled={disabled} required value={value.reason_for_leaving} onChange={(event) => set({ reason_for_leaving: event.target.value })}>
          <option value="">Choose reason</option>{REASONS.map((item) => <option key={item}>{item}</option>)}
        </select>
      </Field>
      <Field label="Employee feedback" required wide><textarea className="field min-h-20 py-2" disabled={disabled} required maxLength={5000} value={value.feedback} onChange={(event) => set({ feedback: event.target.value })} /></Field>
      <Field label="Key roles and responsibilities" required wide><textarea className="field min-h-20 py-2" disabled={disabled} required maxLength={5000} value={value.roles_brief} onChange={(event) => set({ roles_brief: event.target.value })} /></Field>
      <Field label="Handover to"><input className="field" disabled={disabled} maxLength={160} value={value.emp_handover_to} onChange={(event) => set({ emp_handover_to: event.target.value })} /></Field>
      <Field label="Email forwarding to"><input className="field" disabled={disabled} type="email" maxLength={190} value={value.emp_fwd_email} onChange={(event) => set({ emp_fwd_email: event.target.value })} /></Field>
      <Field label="Forwarding contact name"><input className="field" disabled={disabled} maxLength={160} value={value.emp_fwd_name} onChange={(event) => set({ emp_fwd_name: event.target.value })} /></Field>
      <Field label="Client informed">
        <select className="field" disabled={disabled} value={value.emp_client_informed} onChange={(event) => set({ emp_client_informed: event.target.value })}>
          {CLIENT_INFORMED.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </Field>
      <Field label="Suggestions / inputs" required wide><textarea className="field min-h-20 py-2" disabled={disabled} required maxLength={5000} value={value.suggestions} onChange={(event) => set({ suggestions: event.target.value })} /></Field>
      <Field label="Asset return date"><input className="field" disabled={disabled} type="date" value={value.asset_return_date} onChange={(event) => set({ asset_return_date: event.target.value })} /></Field>
      <Field label="Asset handover reason">
        <select className="field" disabled={disabled} value={value.asset_reason} onChange={(event) => set({ asset_reason: event.target.value })}>
          {ASSET_REASONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </Field>
      {value.asset_reason === "Other" && <Field label="Asset reason details"><input className="field" disabled={disabled} maxLength={120} value={value.asset_reason_other} onChange={(event) => set({ asset_reason_other: event.target.value })} /></Field>}
      <Field label="Asset handover to employee"><input className="field" disabled={disabled} maxLength={160} value={value.asset_handover_to_employee} onChange={(event) => set({ asset_handover_to_employee: event.target.value })} /></Field>
    </div>
    <label className="mt-4 flex items-start gap-2 text-xs text-slate-600"><input className="mt-0.5" type="checkbox" disabled={disabled} checked={value.asset_acknowledged} onChange={(event) => set({ asset_acknowledged: event.target.checked })} /><span>I confirm the asset handover details above are correct.</span></label>
    <label className="mt-3 flex items-start gap-2 text-xs text-slate-600"><input className="mt-0.5" type="checkbox" required disabled={disabled} checked={value.declared} onChange={(event) => set({ declared: event.target.checked })} /><span>I confirm that the information provided is accurate and complete.</span></label>
  </>;
}

export async function postJson<T>(path: string, value: unknown): Promise<T> {
  const response = await fetch(`/api/exit/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
    cache: "no-store",
  });
  const result = await response.json() as T & { error?: string; detail?: unknown };
  if (!response.ok) {
    let message = result.error;
    if (!message && typeof result.detail === "string") message = result.detail;
    if (!message && Array.isArray(result.detail)) message = result.detail.map((item) => (item as { msg?: string }).msg || "Invalid value").join(" ");
    throw new Error(message || `Request failed (${response.status}).`);
  }
  return result;
}

export function ExitPublicForm({ invitationToken = "" }: { invitationToken?: string } = {}) {
  const [form, setForm] = useState<EmployeeForm>(emptyForm);
  const [testMode, setTestMode] = useState(false);
  const [invitation, setInvitation] = useState<{ valid: boolean; reason: string; employee_name?: string; employee_email?: string; expires_at?: string } | null>(invitationToken ? null : { valid: true, reason: "" });
  const [result, setResult] = useState<{ reference: string; tracking_pin: string; status: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploadMessage, setUploadMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setTestMode(new URLSearchParams(window.location.search).get("test") === "1");
  }, []);

  useEffect(() => {
    if (!invitationToken) return;
    let cancelled = false;
    fetch(`/api/exit/public/exit-invitations/${encodeURIComponent(invitationToken)}/validate`, { cache: "no-store" })
      .then((response) => response.json() as Promise<{ valid: boolean; reason: string; employee_name?: string; employee_email?: string; expires_at?: string }>)
      .then((result) => {
        if (cancelled) return;
        setInvitation(result);
        if (result.valid) {
          setForm((current) => ({
            ...current,
            employee_name: result.employee_name || current.employee_name,
            email: result.employee_email || current.email,
            invitation_token: invitationToken,
          }));
        }
      })
      .catch(() => { if (!cancelled) setInvitation({ valid: false, reason: "This invitation link could not be checked. Try again later." }); });
    return () => { cancelled = true; };
  }, [invitationToken]);

  const inviteRequired = !invitationToken && !testMode;
  const canSubmit = !inviteRequired && (invitationToken ? invitation?.valid === true : true);

  const dateProblem = useMemo(() => {
    if (form.date_of_joining && form.resignation_date && form.resignation_date < form.date_of_joining) return "Resignation date cannot be before the date of joining.";
    if (form.resignation_date && form.last_working_date && form.last_working_date < form.resignation_date) return "Last working day cannot be before the resignation date.";
    return "";
  }, [form.date_of_joining, form.resignation_date, form.last_working_date]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dateProblem) { setError(dateProblem); return; }
    setBusy(true);
    setError("");
    try {
      const submitted = await postJson<{ reference: string; tracking_pin: string; status: string }>("public/exit-requests", {
        ...form,
        email: form.email || form.personal_email,
        mobile: form.mobile || form.personal_mobile,
        last_working_time: "",
        exit_type: form.exit_type === "Other" && form.exit_type_other.trim() ? `Other: ${form.exit_type_other.trim()}` : form.exit_type,
        invitation_token: invitationToken || form.invitation_token,
      });
      setResult(submitted);
      window.scrollTo({ top: 0, behavior: "smooth" });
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
      <div className="flex items-center justify-between gap-2"><a href="/track" className="text-xs font-medium text-slate-500 hover:text-msi-red">← Track a request</a>{testMode && <span className="border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-800">Test mode · no invitation needed</span>}</div>
      <p className="mt-5 text-[10px] font-semibold uppercase tracking-widest text-msi-red">Mahavir Shree International</p>
      <h1 className="mt-1 text-2xl font-semibold">Employee Exit & No Dues</h1>
      <p className="mt-2 text-sm text-slate-500">Complete your exit details and keep the tracking PIN to check progress.</p>
      {invitationToken && <div className="mt-4 border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
        {!invitation && <p>Checking your invitation…</p>}
        {invitation?.valid && <p>Invitation for <b>{invitation.employee_name}</b> ({invitation.employee_email}). Your name and work email are pre-filled below.</p>}
        {invitation && !invitation.valid && <p className="text-rose-700">{invitation.reason || "This invitation link is invalid or expired."}</p>}
      </div>}
      {result ? <div className="mt-5 space-y-4">
        <div className="border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          Request submitted. Save these details; the tracking PIN is shown only once.
          <div className="mt-3 grid gap-2 sm:grid-cols-2"><p><b>Reference:</b> {result.reference}</p><p><b>Tracking PIN:</b> <span className="font-mono text-lg">{result.tracking_pin}</span></p></div>
        </div>
        <p className="text-xs text-slate-600">You can optionally attach a PDF or DOCX supporting document (maximum 10 MB).</p>
        <div className="flex flex-wrap gap-2"><input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] || null)} /><button type="button" className="btn-secondary" disabled={!file || busy} onClick={() => void upload()}>Upload attachment</button></div>
        {uploadMessage && <p className="text-xs text-emerald-700">{uploadMessage}</p>}
        <div className="flex flex-wrap gap-2"><a href="/track" className="btn-primary">Track your request</a><a href={`/track/${encodeURIComponent(result.reference)}`} className="btn-secondary">View submitted form</a></div>
      </div> : inviteRequired ? <div className="mt-5 border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
        <b className="block text-slate-800">Invitation link required</b>
        <p className="mt-1">New exit requests can be submitted only through the secure invitation link sent by HR & Administration. Please open the link from your email or contact HR for a new invitation.</p>
      </div> : canSubmit ? <form className="mt-5" onSubmit={(event) => void submit(event)}>
        <EmployeeFields value={form} onChange={setForm} />
        {dateProblem && <p className="mt-3 border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{dateProblem}</p>}
        <button type="submit" className="btn-primary mt-5" disabled={busy}>{busy ? "Submitting…" : "Submit exit request"}</button>
      </form> : null}
    </section>
    {error && <div role="alert" className="fixed right-4 top-4 z-[80] flex w-[min(390px,calc(100vw-2rem))] items-start gap-3 border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-lg">
      <span className="min-w-0 flex-1 leading-5">{error}</span>
      <button type="button" aria-label="Close error" onClick={() => setError("")} className="shrink-0 text-rose-500">✕</button>
    </div>}
  </main>;
}
