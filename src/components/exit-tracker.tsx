"use client";

import { useEffect, useState } from "react";
import { EmployeeFields, emptyForm, postJson, type EmployeeForm } from "@/components/exit-public-forms";
import { BrandLogo } from "@/components/common/brand-logo";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { useToast } from "@/components/common/toast-provider";

type TrackProgress = { stage: string; done: boolean; on: string };
type TrackEmployee = { name: string; code: string; department: string; designation: string; date_of_joining: string; last_working_date: string; reason_for_leaving: string; personal_email: string; personal_mobile: string };
type TrackAttachment = { name: string; slot: string; size_bytes: number; uploaded_at: string };
type TrackResult = {
  reference: string; status: string; pending_with: string; next_action: string;
  submitted_at: string; updated_at: string; last_updated: string; completed_at: string;
  return_reason: string; rejection_reason: string;
  employee: TrackEmployee; progress: TrackProgress[]; attachments: TrackAttachment[];
  employee_form?: Record<string, unknown>; sections?: Record<string, Record<string, unknown>>;
};

const statusLabels: Record<string, string> = {
  hr_verification: "HR verification", manager_clearance: "Manager clearance", departmental: "IT, Store & Finance clearance",
  hr_clearance: "HR & Admin clearance", final_approval: "Final approval", returned: "Returned for correction",
  on_hold: "On hold", completed: "Completed", rejected: "Rejected", cancelled: "Cancelled", draft: "Draft",
};
const sectionLabels: Record<string, string> = { hrver: "HR verification", mgr: "Reporting manager clearance", it: "IT clearance", store: "Store & assets clearance", fin: "Finance clearance", hr: "HR & Admin clearance", ap: "Final approval" };

function fmtDate(value?: string) { if (!value) return "—"; const d = new Date(value); return Number.isNaN(d.getTime()) ? value : d.toLocaleString(); }
function statusLabel(value: string) { return statusLabels[value] || value.replaceAll("_", " "); }

function StatusPill({ status }: { status: string }) {
  const tone = status === "completed" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : status === "rejected" || status === "cancelled" ? "border-rose-200 bg-rose-50 text-rose-700" : status === "returned" || status === "on_hold" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-sky-200 bg-sky-50 text-sky-700";
  return <span className={`inline-flex border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${tone}`}>{statusLabel(status)}</span>;
}

function ProgressList({ progress }: { progress: TrackProgress[] }) {
  return <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{progress.map((step, index) => <li key={step.stage} className={`border p-3 ${step.done ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}><div className="flex items-center gap-2"><span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${step.done ? "bg-emerald-600 text-white" : "bg-slate-300 text-white"}`}>{step.done ? "✓" : index + 1}</span><b className="text-[11px] text-slate-800">{step.stage}</b></div><p className="mt-1 pl-7 text-[9px] text-slate-500">{step.done ? (step.on ? fmtDate(step.on) : "Completed") : "Pending"}</p></li>)}</ol>;
}

export function ExitTracker() {
  const toast = useToast();
  const [pin, setPin] = useState("");
  const [tracking, setTracking] = useState<TrackResult | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [form, setForm] = useState<EmployeeForm>(emptyForm);
  const [busy, setBusy] = useState(false);

  async function track(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await postJson<TrackResult>("public/track", { pin: pin.trim() });
      setTracking(result); setCorrecting(false);
      try { sessionStorage.setItem(`public-case-pin:${result.reference}`, pin.trim()); } catch { /* ignore */ }
    } catch (caught) {
      toast.push(caught instanceof Error ? caught.message : "Request status could not be loaded.", "error");
      setTracking(null);
    } finally { setBusy(false); }
  }

  async function resubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tracking) return;
    setBusy(true);
    try {
      await postJson(`public/exit-requests/${encodeURIComponent(tracking.reference)}/resubmit`, { reference: tracking.reference, pin, data: form });
      const refreshed = await postJson<TrackResult>("public/track", { pin: pin.trim() });
      setTracking(refreshed); setCorrecting(false);
      toast.push("Correction submitted. Your request is back in HR verification.", "success");
    } catch (caught) {
      toast.push(caught instanceof Error ? caught.message : "The correction could not be submitted.", "error");
    } finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-8">
    <section className="surface anim-fade-up mx-auto max-w-5xl overflow-hidden">
      <div className="h-[2.5px] w-full bg-[#E21521]" />
      <div className="p-4 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2"><BrandLogo variant="lockup" markClassName="h-8 w-8" compact /><div className="flex items-center gap-2"><a href="/exit-form" className="text-xs font-medium text-slate-500 hover:text-msi-red">← Exit form</a><ThemeToggle /></div></div>
      <p className="mt-5 text-[10px] font-semibold uppercase tracking-widest text-msi-red">Employee Exit</p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">Track your exit request</h1>
      <p className="mt-1 text-xs text-slate-500">Enter the 8-digit tracking PIN you received when you submitted the form. No reference number is needed.</p>
      <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => void track(event)}>
        <label className="sm:w-72"><span className="field-label">Tracking PIN</span><input className="field tracking-widest" required inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={12} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} placeholder="8-digit PIN"/></label>
        <button className="btn-primary h-9 sm:w-44" disabled={busy}>{busy ? "Checking…" : "Check status"}</button>
      </form>
      {tracking && <div className="mt-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div><span className="text-[9px] uppercase tracking-wide text-slate-400">Reference</span><b className="block font-mono text-lg">{tracking.reference}</b></div>
          <div className="flex flex-wrap items-center gap-2"><StatusPill status={tracking.status}/><a href={`/track/${encodeURIComponent(tracking.reference)}`} onClick={() => { try { sessionStorage.setItem(`public-case-pin:${tracking.reference}`, pin.trim()); } catch { /* ignore */ } }} className="btn-secondary h-8 text-[10px]">View submitted form</a></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Pending with</span><b className="mt-1 block text-xs">{tracking.pending_with || statusLabel(tracking.status)}</b></div>
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Submitted</span><b className="mt-1 block text-xs">{fmtDate(tracking.submitted_at)}</b></div>
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Last updated</span><b className="mt-1 block text-xs">{fmtDate(tracking.updated_at)}</b></div>
          <div className="bg-slate-50 p-3"><span className="text-[9px] uppercase text-slate-400">Completed</span><b className="mt-1 block text-xs">{fmtDate(tracking.completed_at)}</b></div>
        </div>
        <div><h2 className="mb-2 text-xs font-semibold text-slate-800">Employee</h2><div className="grid gap-2 border border-slate-100 p-3 text-[11px] sm:grid-cols-3"><div><span className="block text-[9px] uppercase text-slate-400">Name</span><b>{tracking.employee?.name || "—"}</b></div><div><span className="block text-[9px] uppercase text-slate-400">Code</span><b>{tracking.employee?.code || "—"}</b></div><div><span className="block text-[9px] uppercase text-slate-400">Department</span><b>{tracking.employee?.department || "—"}</b></div><div><span className="block text-[9px] uppercase text-slate-400">Designation</span><b>{tracking.employee?.designation || "—"}</b></div><div><span className="block text-[9px] uppercase text-slate-400">Last working date</span><b>{tracking.employee?.last_working_date || "—"}</b></div><div><span className="block text-[9px] uppercase text-slate-400">Reason</span><b>{tracking.employee?.reason_for_leaving || "—"}</b></div></div></div>
        <div><h2 className="mb-2 text-xs font-semibold text-slate-800">Clearance progress</h2><ProgressList progress={tracking.progress || []}/></div>
        {tracking.return_reason && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><b>Correction requested:</b> {tracking.return_reason}</p>}
        {tracking.rejection_reason && <p className="border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"><b>Reason for rejection:</b> {tracking.rejection_reason}</p>}
        {tracking.attachments?.length > 0 && <div><h2 className="mb-2 text-xs font-semibold text-slate-800">Uploaded documents</h2><ul className="divide-y border border-slate-100 text-[11px]">{tracking.attachments.map((file, index) => <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 p-2.5"><span className="truncate">{file.name}</span><span className="shrink-0 text-slate-400">{Math.max(1, Math.round(file.size_bytes / 1024))} KB · {fmtDate(file.uploaded_at)}</span></li>)}</ul></div>}
        {tracking.status === "returned" && <button className="btn-primary" type="button" onClick={() => setCorrecting(!correcting)}>{correcting ? "Close correction form" : "Correct and resubmit"}</button>}
        {correcting && <form onSubmit={(event) => void resubmit(event)}><p className="mb-3 text-xs text-slate-500">Enter the employee details again to resubmit the corrected request.</p><EmployeeFields value={form} onChange={setForm}/><button className="btn-primary mt-4" disabled={busy}>{busy ? "Submitting…" : "Resubmit correction"}</button></form>}
      </div>}
      </div>
    </section>
  </main>;
}

export function ExitCaseView({ reference }: { reference: string }) {
  const toast = useToast();
  const [pin, setPin] = useState("");
  const [data, setData] = useState<TrackResult | null>(null);
  const [needsPin, setNeedsPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const storageKey = `public-case-pin:${reference}`;

  async function load(value: string) {
    setBusy(true);
    try {
      const result = await postJson<TrackResult>("public/case/view", { reference, pin: value });
      setData(result); setNeedsPin(false);
      try { sessionStorage.setItem(storageKey, value); } catch { /* ignore */ }
    } catch (caught) {
      toast.push(caught instanceof Error ? caught.message : "This form could not be opened.", "error");
      setNeedsPin(true);
    } finally { setBusy(false); }
  }
  useEffect(() => {
    let saved = "";
    try { saved = sessionStorage.getItem(storageKey) || ""; } catch { /* ignore */ }
    if (saved) { setPin(saved); void load(saved); } else setNeedsPin(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  const form = data?.employee_form || {};
  const sections = data?.sections || {};
  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-8">
    <section className="surface anim-fade-up mx-auto max-w-5xl overflow-hidden">
      <div className="h-[2.5px] w-full bg-[#E21521]" />
      <div className="p-4 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2"><a href="/track" className="text-xs font-medium text-slate-500 hover:text-msi-red">← Track request</a><div className="flex items-center gap-2"><span className="font-mono text-[10px] text-slate-400">{reference}</span><ThemeToggle /></div></div>
      {needsPin && <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); void load(pin.trim()); }}><label className="sm:w-72"><span className="field-label">Tracking PIN</span><input className="field" required inputMode="numeric" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} placeholder="8-digit PIN"/></label><button className="btn-primary h-9 sm:w-40" disabled={busy}>{busy ? "Checking…" : "Open form"}</button></form>}
      {data && <>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-msi-red">Submitted exit form</p><h1 className="mt-1 text-xl font-semibold">{data.employee?.name || reference}</h1><p className="mt-1 text-[11px] text-slate-500">{data.employee?.designation} · {data.employee?.department} · Last working {data.employee?.last_working_date || "—"}</p></div><StatusPill status={data.status}/></div>
        <div className="mt-5"><h2 className="mb-2 text-xs font-semibold">Progress</h2><ProgressList progress={data.progress || []}/></div>
        {data.return_reason && <p className="mt-4 border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><b>Correction requested:</b> {data.return_reason}</p>}
        <div className="mt-5"><h2 className="mb-2 text-xs font-semibold">Employee details</h2><dl className="grid gap-x-6 gap-y-2 border border-slate-100 p-4 text-[11px] sm:grid-cols-2 lg:grid-cols-3">{Object.entries(form).filter(([key]) => !["declared", "invitation_token", "roles_brief", "feedback", "suggestions"].includes(key)).map(([key, value]) => <div key={key}><dt className="text-[9px] uppercase tracking-wide text-slate-400">{key.replaceAll("_", " ")}</dt><dd className="break-words font-medium text-slate-800">{String(value ?? "") || "—"}</dd></div>)}</dl></div>
        {[["roles_brief", "Key roles and responsibilities"], ["feedback", "Exit feedback"], ["suggestions", "Suggestions"]].map(([key, label]) => form[key] ? <div key={key} className="mt-3 border border-slate-100 p-3"><h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</h3><p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{String(form[key])}</p></div> : null)}
        <div className="mt-5"><h2 className="mb-2 text-xs font-semibold">Clearance sections</h2>{Object.keys(sections).length === 0 ? <p className="border border-slate-100 p-3 text-[11px] text-slate-500">No clearance section has been recorded yet.</p> : <div className="grid gap-3 sm:grid-cols-2">{Object.entries(sections).filter(([key]) => sectionLabels[key]).map(([key, value]) => <div key={key} className="border border-slate-100 p-3"><h3 className="text-[11px] font-semibold text-slate-800">{sectionLabels[key]}</h3><dl className="mt-2 space-y-1 text-[10px]">{Object.entries(value || {}).filter(([, entry]) => typeof entry !== "object" || entry === null).map(([field, entry]) => <div key={field} className="flex justify-between gap-3"><dt className="text-slate-500">{field.replaceAll("_", " ")}</dt><dd className="text-right font-medium text-slate-800">{String(entry ?? "") || "—"}</dd></div>)}</dl></div>)}</div>}</div>
        {data.attachments?.length > 0 && <div className="mt-5"><h2 className="mb-2 text-xs font-semibold">Uploaded documents</h2><ul className="divide-y border border-slate-100 text-[11px]">{data.attachments.map((file, index) => <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 p-2.5"><span className="truncate">{file.name}</span><span className="shrink-0 text-slate-400">{Math.max(1, Math.round(file.size_bytes / 1024))} KB · {fmtDate(file.uploaded_at)}</span></li>)}</ul></div>}
        <div className="mt-6 border-t border-slate-100 pt-4 text-[10px] text-slate-400">Read-only view. For any correction in the form, contact HR & Administration.</div>
      </>}
      </div>
    </section>
  </main>;
}
