"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText, FolderKanban, History, Mail, RefreshCw, RotateCcw, Search, Send, Settings2, Upload, UserPlus, Users, Workflow } from "lucide-react";
import type { ExitView } from "@/lib/workspace-navigation";
import { WorkflowProgressDiagram } from "@/components/workflow-context";
import type { WorkflowDefinition, WorkflowNodeState } from "@/lib/workflow-types";

type ExitCase = {
  reference: string;
  status: string;
  employee_code: string;
  employee_name: string;
  department: string;
  designation: string;
  last_working_date: string;
  next_action: string;
  created_at?: string;
  updated_at?: string;
  employee?: Record<string, unknown>;
  sections?: Record<string, Record<string, unknown>>;
  return_reason?: string;
  attachments?: { id: string; name: string; size_bytes: number; mime_type: string }[];
  audit?: { actor: string; action: string; detail: Record<string, unknown>; created_at: string }[];
  workflow?: { disabled_stages: string[]; is_platform_admin?: boolean };
};

type EmailTemplate = { event: string; label?: string; subject: string; body: string; html_body?: string; is_custom?: boolean; updated_at?: string | null };
type EmailSettings = { enabled: boolean; smtp_host: string; smtp_port: number; smtp_secure: boolean; smtp_user: string; smtp_password?: string; has_password?: boolean; mail_from: string; event_recipients: Record<string, string>; events_disabled: string[]; updated_at?: string | null; updated_by?: string | null };
type EmailDelivery = { id: string; reference: string; event: string; event_label?: string; recipient: string; subject: string; status: string; attempts: number; last_error: string; created_at: string };
type Invitation = { id: string; employee_name: string; employee_email: string; created_by: string; created_at: string; expires_at: string; used_at: string | null; revoked_at: string | null; case_reference: string; state: string; email_status: string; email_attempts: number; email_last_error: string; invitation_url?: string };
type WorkflowConfig = { groups: { id: string; label?: string; stages: string[] }[]; disabled_stages: string[]; stage_roles: Record<string, string>; form_roles: string[] };
type WorkflowPayload = { configuration: WorkflowConfig; stages: { key: string; label: string }[]; is_default: boolean; updated_at?: string | null; updated_by?: string | null };
type ReportData = { total: number; counts: Record<string, number>; departments: { department: string; total: number; active: number; completed: number }[]; cases: ExitCase[] };

const sectionFields: Record<string, string[]> = {
  hrver: ["verified", "remarks"],
  mgr: ["status", "pending_duties", "tasks_completed", "knowledge_transfer", "handover_completed", "handover_to", "fwd_name", "fwd_email", "client_informed", "details", "tasks", "remarks", "hod_name", "hod_designation", "hod_company", "hod_email", "hod_mobile"],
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

const closedStatuses = new Set(["completed", "rejected", "cancelled"]);
const historyStatuses = new Set(["completed", "rejected", "cancelled"]);
const allStatuses = ["hr_verification", "manager_clearance", "departmental", "hr_clearance", "final_approval", "returned", "on_hold", "completed", "rejected", "cancelled"];

const workflowColumns: { key: string; label: string; hint: string; statuses: string[] }[] = [
  { key: "hr_verification", label: "HR verification", hint: "Verify employee details", statuses: ["hr_verification"] },
  { key: "manager_clearance", label: "Manager clearance", hint: "Tasks and handover", statuses: ["manager_clearance"] },
  { key: "departmental", label: "Departmental clearance", hint: "IT · Store · Finance", statuses: ["departmental"] },
  { key: "hr_clearance", label: "HR & Admin clearance", hint: "Letters and acknowledgements", statuses: ["hr_clearance"] },
  { key: "final_approval", label: "Final approval", hint: "Approve and close the case", statuses: ["final_approval"] },
  { key: "attention", label: "Returned / On hold", hint: "Needs correction or resume", statuses: ["returned", "on_hold"] },
];

const panels: { key: ExitView; title: string; icon: typeof Workflow }[] = [
  { key: "cases", title: "Exit cases", icon: FolderKanban },
  { key: "workflow", title: "Clearance workflow", icon: Workflow },
  { key: "history", title: "Exit history", icon: History },
  { key: "invitations", title: "Invitations", icon: UserPlus },
  { key: "report", title: "Report", icon: FileText },
  { key: "email", title: "Email", icon: Mail },
  { key: "control", title: "Workflow permissions", icon: Settings2 },
];

const roleOptions = ["hr_admin", "department_head", "department_admin", "manager", "it", "store", "finance", "approver", "employee", "super_admin"];
const requiredFields = new Set(["verified", "status", "pending_duties", "tasks_completed", "handover_completed", "reviewed", "assets_returned", "tools_returned_choice", "goods_returned_choice", "consumption_sheet_choice", "computer_returned_choice", "asset_return_date", "asset_reason", "asset_acknowledged", "loan_cleared", "advance_cleared", "reimbursement_cleared", "bank_informed", "insurer_informed", "id_card_choice", "sim_card_choice", "mobile_phone_choice", "vehicle_choice", "business_card_choice", "pf_cit_letter_choice", "gratuity_letter_choice", "experience_letter_choice", "decision", "final_status"]);

function labelFor(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const previewValues: Record<string, string> = {
  employee_name: "Aarav Sharma", employee_code: "MSI-1024", reference: "EXIT-2026-0001", status: "HR verification",
  stage: "HR verification", pending_action: "HR verification", next_action: "HR verification",
  case_link: "https://dsa.msi.com.np/exit-process", invitation_link: "https://dsa.msi.com.np/exit-form/sample-link",
  expires_at: "20 Dec 2026, 17:00", recipient_name: "HR Admin", reason: "Please correct your personal email.",
};
function renderPreview(text: string) {
  return text.replace(/\{\{?\s*([a-z_]+)\s*\}?\}/g, (match, key: string) => previewValues[key] ?? match);
}

function statusTone(status: string) {
  if (status === "completed" || status === "sent" || status === "active" || status === "used") return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (status === "rejected" || status === "cancelled" || status === "failed" || status === "expired") return "bg-rose-50 text-rose-700 ring-rose-200";
  if (status === "returned" || status === "on_hold" || status === "pending" || status === "skipped") return "bg-amber-50 text-amber-800 ring-amber-200";
  return "bg-blue-50 text-blue-700 ring-blue-200";
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/exit/${path}`, { ...init, cache: "no-store" });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string; detail?: unknown } | null;
    let detail = payload?.error;
    if (!detail && typeof payload?.detail === "string") detail = payload.detail;
    if (!detail && Array.isArray(payload?.detail)) {
      detail = payload.detail.map((item) => (item as { msg?: string }).msg || "Invalid value").join(" ");
    }
    throw new Error(detail || `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

function availableSections(item: ExitCase | null | undefined) {
  if (!item) return [];
  const disabled = item.workflow?.disabled_stages || [];
  return (sectionByStatus[item.status] || []).filter((key) => !disabled.includes(key));
}

export function ExitProcessWorkspace({ panel, onPanelChange }: { panel?: ExitView; onPanelChange?: (panel: ExitView) => void } = {}) {
  const [localPanel, setLocalPanel] = useState<ExitView>("cases");
  const view = panel ?? localPanel;
  function choosePanel(next: ExitView) {
    if (onPanelChange) onPanelChange(next);
    else setLocalPanel(next);
  }
  const [cases, setCases] = useState<ExitCase[]>([]);
  const [selected, setSelected] = useState<ExitCase | null>(null);
  const [search, setSearch] = useState("");
  const [caseStatusFilter, setCaseStatusFilter] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [section, setSection] = useState("");
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [reason, setReason] = useState("");
  const [adminStatus, setAdminStatus] = useState("");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [isExitAdmin, setIsExitAdmin] = useState(false);
  const [emailTab, setEmailTab] = useState<"templates" | "deliveries" | "settings">("templates");
  const [emailSettings, setEmailSettings] = useState<EmailSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<EmailSettings | null>(null);
  const [testEmailTo, setTestEmailTo] = useState("");
  const [newTemplate, setNewTemplate] = useState({ event: "", subject: "", body: "" });
  const [showNewTemplate, setShowNewTemplate] = useState(false);

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateDraft, setTemplateDraft] = useState<EmailTemplate | null>(null);
  const [templateSearch, setTemplateSearch] = useState("");

  const [deliveries, setDeliveries] = useState<EmailDelivery[]>([]);
  const [deliveryFilter, setDeliveryFilter] = useState("");
  const [deliverySummary, setDeliverySummary] = useState<Record<string, number>>({});

  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteResult, setInviteResult] = useState<Invitation | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitationSearch, setInvitationSearch] = useState("");

  const [report, setReport] = useState<ReportData | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowPayload | null>(null);
  const [workflowDraft, setWorkflowDraft] = useState<WorkflowConfig | null>(null);
  const [exitWorkflow, setExitWorkflow] = useState<{ workflow: { id: string; name: string; definition: WorkflowDefinition } | null; nodeStates: Record<string, WorkflowNodeState>; canViewTechnical?: boolean } | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadCases(query = search, statusValue = caseStatusFilter) {
    const rows = await requestJson<ExitCase[]>(`cases?q=${encodeURIComponent(query)}&status_filter=${encodeURIComponent(statusValue)}`);
    setCases(rows);
  }

  async function openCase(reference: string) {
    setError("");
    try {
      const item = await requestJson<ExitCase>(`cases/${encodeURIComponent(reference)}`);
      setSelected(item);
      setAdminStatus(item.status);
      const activeSections = availableSections(item);
      setSection(activeSections[0] || "");
      setDraft(item.sections?.[activeSections[0]] || {});
      setReason("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load this exit case.");
    }
  }

  function openCaseFromBoard(reference: string) {
    choosePanel("cases");
    void openCase(reference);
  }

  async function loadTemplates() {
    const rows = await requestJson<EmailTemplate[]>("email-templates");
    setTemplates(rows);
    setTemplateDraft((current) => rows.find((item) => item.event === current?.event) || rows[0] || null);
  }

  async function loadDeliveries(statusValue = deliveryFilter) {
    const [rows, summary] = await Promise.all([
      requestJson<EmailDelivery[]>(`email-deliveries?status_filter=${encodeURIComponent(statusValue)}`),
      requestJson<Record<string, number>>("email-deliveries/summary"),
    ]);
    setDeliveries(rows);
    setDeliverySummary(summary);
  }

  async function loadInvitations() {
    setInvitations(await requestJson<Invitation[]>("invitations"));
  }

  async function loadReport() {
    setReport(await requestJson<ReportData>("report"));
  }

  async function loadWorkflow() {
    const data = await requestJson<WorkflowPayload>("control/workflow");
    setWorkflow(data);
    setWorkflowDraft(JSON.parse(JSON.stringify(data.configuration)) as WorkflowConfig);
  }

  useEffect(() => {
    void loadCases().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Exit cases could not be loaded."));
  }, []);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { permissions?: string[]; isExitAdmin?: boolean } | null) => {
        const department = (data as { departmentCode?: string } | null)?.departmentCode?.toUpperCase();
        const role = (data as { roleKey?: string } | null)?.roleKey || "";
        const isDsaAdmin = department === "DSA" && ["department_head", "department_admin", "super_admin", "director"].includes(role);
        if (data?.permissions?.includes("platform.manage") || isDsaAdmin) setIsPlatformAdmin(true);
        if (data?.permissions?.includes("platform.manage") || isDsaAdmin || data?.isExitAdmin || (["HRA", "DSA"].includes(department || "") && ["department_head", "department_admin", "super_admin", "director"].includes(role))) setIsExitAdmin(true);
      })
      .catch(() => {});
  }, []);

  async function loadEmailSettings() {
    const data = await requestJson<EmailSettings>("email-settings");
    setEmailSettings(data);
    setSettingsDraft({ ...data, smtp_password: "" });
  }

  useEffect(() => {
    const fail = (fallback: string) => (caught: unknown) => setError(caught instanceof Error ? caught.message : fallback);
    if (view === "email" && isExitAdmin) { void loadTemplates().catch(fail("Email templates could not be loaded.")); void loadEmailSettings().catch(() => undefined); }
    if (view === "email" && isExitAdmin && emailTab === "deliveries") void loadDeliveries().catch(fail("Email delivery history could not be loaded."));
    if (view === "email" && isExitAdmin && emailTab === "settings") void loadEmailSettings().catch(fail("Email settings could not be loaded."));
    if (view === "invitations") void loadInvitations().catch(fail("Invitations could not be loaded."));
    if (view === "report") void loadReport().catch(fail("The exit report could not be loaded."));
    if (view === "control" && isPlatformAdmin) void loadWorkflow().catch(fail("Workflow configuration could not be loaded."));
  }, [view, emailTab, isPlatformAdmin, isExitAdmin]);

  useEffect(() => {
    if (view === "email" && isExitAdmin && emailTab === "deliveries") void loadDeliveries().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Email delivery history could not be loaded."));
  }, [deliveryFilter]);

  const progressStatus = selected?.status || "";
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/workflows/context?module=exit&status=${encodeURIComponent(progressStatus)}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!cancelled && data) setExitWorkflow(data); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [progressStatus]);

  const activeSections = useMemo(() => availableSections(selected), [selected]);

  const stats = useMemo(() => ({
    total: cases.length,
    active: cases.filter((item) => !closedStatuses.has(item.status)).length,
    attention: cases.filter((item) => item.status === "returned" || item.status === "on_hold").length,
    completed: cases.filter((item) => item.status === "completed").length,
  }), [cases]);

  const historyCases = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    return cases
      .filter((item) => historyStatuses.has(item.status))
      .filter((item) => !query || `${item.reference} ${item.employee_name} ${item.employee_code} ${item.department} ${item.status}`.toLowerCase().includes(query));
  }, [cases, historySearch]);

  const visiblePanels = useMemo(() => panels.filter((item) => (item.key !== "control" && item.key !== "workflow") || isPlatformAdmin), [isPlatformAdmin]);

  const visibleTemplates = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    return templates.filter((item) => !query || `${item.event} ${item.label || ""}`.toLowerCase().includes(query));
  }, [templates, templateSearch]);

  const visibleInvitations = useMemo(() => {
    const query = invitationSearch.trim().toLowerCase();
    return invitations.filter((item) => !query || `${item.employee_name} ${item.employee_email} ${item.case_reference} ${item.state}`.toLowerCase().includes(query));
  }, [invitations, invitationSearch]);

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
      setAdminStatus(updated.status);
      setMessage(submit ? `${sectionLabels[section]} submitted.` : "Draft saved.");
      await loadCases();
      const next = availableSections(updated);
      setSection(next[0] || "");
      setDraft(updated.sections?.[next[0]] || {});
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The clearance could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function applyAction(action: "return" | "reject" | "hold" | "resume" | "cancel") {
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
      setAdminStatus(updated.status);
      const actionLabel = { return: "returned", reject: "rejected", hold: "put on hold", resume: "resumed", cancel: "cancelled" }[action];
      setMessage(`Case ${actionLabel}.`);
      setReason("");
      await loadCases();
      const next = availableSections(updated);
      setSection(next[0] || "");
      setDraft(updated.sections?.[next[0]] || {});
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The case action could not be applied.");
    } finally {
      setBusy(false);
    }
  }

  async function saveAdminStatus() {
    if (!selected || !adminStatus) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await requestJson<ExitCase>(`cases/${encodeURIComponent(selected.reference)}/admin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: adminStatus, reason }),
      });
      setMessage(`Status set to ${labelFor(adminStatus)}.`);
      await openCase(selected.reference);
      await loadCases();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The case status could not be updated.");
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
    setMessage("");
    try {
      const saved = await requestJson<EmailTemplate>(`email-templates/${templateDraft.event}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: templateDraft.subject, body: templateDraft.body, html_body: templateDraft.html_body || "" }),
      });
      setTemplates((current) => current.map((item) => item.event === saved.event ? { ...item, ...saved } : item));
      setTemplateDraft((current) => current ? { ...current, ...saved } : saved);
      setMessage(`Template "${saved.label || labelFor(saved.event)}" saved.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Email template could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function createTemplate() {
    if (!newTemplate.event.trim() || !newTemplate.subject.trim() || !newTemplate.body.trim()) { setError("Event key, subject and message are required for a new template."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const created = await requestJson<EmailTemplate>("email-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: newTemplate.event.trim().toLowerCase(), subject: newTemplate.subject.trim(), body: newTemplate.body.trim(), html_body: "" }) });
      setTemplates((current) => [...current, created]);
      setTemplateDraft(created);
      setNewTemplate({ event: "", subject: "", body: "" });
      setShowNewTemplate(false);
      setMessage(`Template "${created.label || created.event}" created.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Email template could not be created."); }
    finally { setBusy(false); }
  }

  async function saveEmailSettings() {
    if (!settingsDraft) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await requestJson<EmailSettings>("email-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settingsDraft) });
      setEmailSettings(saved);
      setSettingsDraft({ ...saved, smtp_password: "" });
      setMessage(saved.enabled ? "Email settings saved. Live email sending is enabled." : "Email settings saved. Email sending is off.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Email settings could not be saved."); }
    finally { setBusy(false); }
  }

  async function sendTestEmail() {
    if (!testEmailTo.trim()) { setError("Enter an email address for the test message."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      await requestJson<{ sent: boolean }>("email-settings/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: testEmailTo.trim() }) });
      setMessage(`Test email sent to ${testEmailTo.trim()}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Test email could not be sent."); }
    finally { setBusy(false); }
  }

  async function resetTemplate() {
    if (!templateDraft) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await requestJson<EmailTemplate>(`email-templates/${templateDraft.event}/reset`, { method: "POST" });
      setTemplates((current) => current.map((item) => item.event === saved.event ? { ...item, ...saved } : item));
      setTemplateDraft((current) => current ? { ...current, ...saved } : saved);
      setMessage(`Template "${saved.label || labelFor(saved.event)}" reset to default.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Email template could not be reset.");
    } finally {
      setBusy(false);
    }
  }

  async function retryDelivery(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await requestJson<{ status: string; last_error: string }>(`email-deliveries/${id}/retry`, { method: "POST" });
      setMessage(result.status === "sent" ? "Email sent." : `Email not sent: ${result.last_error || result.status}`);
      await loadDeliveries();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Email retry failed.");
    } finally {
      setBusy(false);
    }
  }

  async function retryFailedDeliveries() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await requestJson<{ tried: number; sent: number; failed: number }>("email-deliveries/retry-failed", { method: "POST" });
      setMessage(`Retried ${result.tried}: ${result.sent} sent, ${result.failed} still failed.`);
      await loadDeliveries();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed emails could not be retried.");
    } finally {
      setBusy(false);
    }
  }

  async function createInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setInviteResult(null);
    try {
      const created = await requestJson<Invitation>("invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employee_name: inviteName, employee_email: inviteEmail }),
      });
      setInviteResult(created);
      setInviteName("");
      setInviteEmail("");
      setMessage(created.email_status === "sent"
        ? `Invitation email sent to ${created.employee_email}.`
        : "Invitation created. SMTP is not configured, so copy the secure link below and share it with the employee.");
      await loadInvitations();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Invitation could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvitation(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await requestJson<Invitation>(`invitations/${id}/revoke`, { method: "POST" });
      setMessage("Invitation revoked.");
      await loadInvitations();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Invitation could not be revoked.");
    } finally {
      setBusy(false);
    }
  }

  function updateWorkflowDraft(updater: (current: WorkflowConfig) => WorkflowConfig) {
    setWorkflowDraft((current) => (current ? updater(current) : current));
  }

  function toggleDisabledStage(stage: string) {
    updateWorkflowDraft((current) => ({
      ...current,
      disabled_stages: current.disabled_stages.includes(stage)
        ? current.disabled_stages.filter((item) => item !== stage)
        : [...current.disabled_stages, stage],
    }));
  }

  async function publishWorkflow() {
    if (!workflowDraft) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await requestJson<WorkflowPayload>("control/workflow", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(workflowDraft),
      });
      setWorkflow(saved);
      setWorkflowDraft(JSON.parse(JSON.stringify(saved.configuration)) as WorkflowConfig);
      setMessage("Workflow configuration published.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Workflow configuration could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-msi-red">EXIT PROCESS · WORKSPACE</p>
          <h1 className="mt-1 text-2xl font-semibold">Exit Process</h1>
          <p className="mt-1 text-sm text-slate-500">Manage employee clearances, invitations, official forms, and HR emails.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => { setInviteOpen(true); setInviteResult(null); setError(""); setMessage(""); }}><UserPlus size={14} />Invite employee</button>
          <a className="btn-secondary" href="/exit-form?test=1" target="_blank" rel="noreferrer">Public exit form</a>
          <a className="btn-secondary" href="/track" target="_blank" rel="noreferrer">Track request</a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="surface px-4 py-3"><div className="text-xl font-semibold text-slate-900">{stats.total}</div><div className="mt-0.5 text-[10px] text-slate-500">Total exit cases</div></div>
        <div className="surface px-4 py-3"><div className="text-xl font-semibold text-blue-700">{stats.active}</div><div className="mt-0.5 text-[10px] text-slate-500">In progress</div></div>
        <div className="surface px-4 py-3"><div className="text-xl font-semibold text-amber-700">{stats.attention}</div><div className="mt-0.5 text-[10px] text-slate-500">Returned or on hold</div></div>
        <div className="surface px-4 py-3"><div className="text-xl font-semibold text-emerald-700">{stats.completed}</div><div className="mt-0.5 text-[10px] text-slate-500">Completed</div></div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {visiblePanels.map(({ key, title, icon: Icon }) => (
          <button key={key} type="button" onClick={() => { choosePanel(key); setError(""); setMessage(""); setInviteResult(null); }} className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs ${view === key ? "border-msi-red font-semibold text-msi-red" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            <Icon size={14} />{title}
          </button>
        ))}
      </div>

      {error && <div role="alert" className="fixed right-4 top-4 z-[90] flex w-[min(400px,calc(100vw-2rem))] items-start gap-3 border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-xl"><span className="min-w-0 flex-1 leading-5">{error}</span><button type="button" aria-label="Close error" onClick={() => setError("")} className="shrink-0 text-rose-500">✕</button></div>}
      {message && <div role="status" className="fixed right-4 top-4 z-[90] flex w-[min(400px,calc(100vw-2rem))] items-start gap-3 border border-emerald-200 bg-white px-4 py-3 text-sm text-emerald-700 shadow-xl"><span className="min-w-0 flex-1 leading-5">{message}</span><button type="button" aria-label="Close message" onClick={() => setMessage("")} className="shrink-0 text-emerald-600">✕</button></div>}

      {view === "cases" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.5fr)]">
          <section className="surface overflow-hidden">
            <div className="flex gap-2 border-b border-slate-100 p-3">
              <div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field h-9 pl-9 text-xs" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void loadCases(); }} placeholder="Search reference, name or code" /></div>
              <button type="button" className="btn-secondary h-9 px-2" aria-label="Refresh cases" onClick={() => void loadCases()}><RefreshCw size={14} /></button>
            </div>
            <div className="flex flex-wrap gap-1 border-b border-slate-100 px-3 py-2">
              <button type="button" onClick={() => { setCaseStatusFilter(""); void loadCases(search, "").catch(() => undefined); }} className={`rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${caseStatusFilter === "" ? "bg-rose-50 text-msi-red ring-rose-200" : "bg-white text-slate-500 ring-slate-200"}`}>All</button>
              {["hr_verification", "manager_clearance", "departmental", "hr_clearance", "final_approval", "returned", "on_hold", "completed", "rejected", "cancelled"].map((statusValue) => (
                <button key={statusValue} type="button" onClick={() => { setCaseStatusFilter(statusValue); void loadCases(search, statusValue).catch(() => undefined); }} className={`rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${caseStatusFilter === statusValue ? "bg-rose-50 text-msi-red ring-rose-200" : "bg-white text-slate-500 ring-slate-200"}`}>{labelFor(statusValue)}</button>
              ))}
            </div>
            <div className="divide-y divide-slate-100">
              {cases.map((item) => <button key={item.reference} type="button" onClick={() => void openCase(item.reference)} className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${selected?.reference === item.reference ? "bg-rose-50/70" : ""}`}>
                <div className="flex items-center justify-between gap-2"><b className="text-xs text-slate-800">{item.employee_name || "Employee request"}</b><span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${statusTone(item.status)}`}>{labelFor(item.status)}</span></div>
                <div className="mt-1 text-[10px] text-slate-500">{item.reference} · {item.employee_code} · {item.department}</div>
                <div className="mt-1 text-[9px] text-slate-400">Next: {item.next_action}</div>
              </button>)}
              {!cases.length && <p className="px-4 py-10 text-center text-xs text-slate-400">No exit cases found.</p>}
            </div>
          </section>

          <section className="surface min-h-[420px] p-4 sm:p-5">
            {!selected && <div className="grid min-h-[380px] place-items-center text-center"><div><Workflow size={25} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-medium text-slate-600">Select an exit case</p><p className="mt-1 text-xs text-slate-400">The case record, workflow and downloads will appear here.</p></div></div>}
            {selected && <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div><p className="text-[10px] font-semibold uppercase tracking-wider text-msi-red">{selected.reference}</p><h2 className="mt-1 text-lg font-semibold">{selected.employee_name}</h2><p className="mt-1 text-xs text-slate-500">{selected.employee_code} · {selected.department} · {selected.designation}</p></div>
                <div className="flex flex-wrap gap-2">
                  <a className="btn-secondary h-8 text-[10px]" href={`/exit-process/document/${encodeURIComponent(selected.reference)}`} target="_blank" rel="noreferrer"><FileText size={13} />View document</a>
                  <a className="btn-secondary h-8 text-[10px]" href={`/api/exit/cases/${encodeURIComponent(selected.reference)}/document.pdf`}><Download size={13} />PDF</a>
                  <a className="btn-secondary h-8 text-[10px]" href={`/api/exit/cases/${encodeURIComponent(selected.reference)}/document.docx`}><Download size={13} />DOCX</a>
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
                        <span className="field-label">{fieldLabel}{requiredFields.has(key) ? " *" : ""}</span>
                        {options ? <select className="field" required={requiredFields.has(key)} value={String(value ?? "")} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}>{options.map(([option, label]) => <option key={option} value={option}>{label}</option>)}</select>
                          : ["remarks", "details", "tasks", "assets"].includes(key) ? <textarea className="field min-h-20 py-2" value={Array.isArray(value) || (typeof value === "object" && value !== null) ? JSON.stringify(value, null, 2) : String(value ?? "")} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} placeholder={["tasks", "assets"].includes(key) ? '[{"title":"Example","status":"Complete"}]' : ""} />
                            : <input className="field" type={key === "asset_return_date" ? "date" : "text"} value={String(value ?? "")} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />}
                      </label>;
                    })}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => void saveSection(false)}>Save draft</button>
                    <button type="button" className="btn-primary" disabled={busy} onClick={() => void saveSection(true)}>Submit clearance</button>
                  </div>
                </div>
              )}
              {activeSections.length === 0 && !closedStatuses.has(selected.status) && selected.status !== "on_hold" && <p className="mt-5 border border-slate-100 bg-slate-50 p-3 text-xs text-slate-500">No clearance stage is active for this status. Use the case actions below or ask the Super Admin to check the workflow configuration.</p>}

              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Supporting documents</h3>
                  <label className="btn-secondary h-8 cursor-pointer text-[10px]"><Upload size={13} />Upload PDF/DOCX<input className="sr-only" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy} onChange={(event) => void uploadAttachment(event.target.files?.[0])} /></label>
                </div>
                <div className="mt-2 divide-y divide-slate-100">
                  {(selected.attachments || []).map((item) => <a key={item.id} href={`/api/exit/attachments/${item.id}/download`} className="flex items-center justify-between gap-2 py-2 text-xs text-slate-600 hover:text-msi-red"><span className="truncate">{item.name}</span><Download size={13} /></a>)}
                  {!selected.attachments?.length && <p className="py-2 text-[10px] text-slate-400">No supporting documents attached.</p>}
                </div>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold">Case actions</h3>
                {selected.status === "on_hold" ? <button type="button" className="btn-primary mt-3" disabled={busy} onClick={() => void applyAction("resume")}>Resume workflow</button> : !closedStatuses.has(selected.status) && <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input className="field h-9 min-w-[220px] flex-1 text-xs" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason required for hold, return or reject" />
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void applyAction("hold")}>Hold</button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void applyAction("return")}>Return</button>
                  <button type="button" className="btn-secondary text-rose-700" disabled={busy} onClick={() => void applyAction("reject")}>Reject</button>
                  <button type="button" className="btn-secondary text-slate-600" disabled={busy} onClick={() => void applyAction("cancel")}>Cancel case</button>
                </div>}
              </div>

              {isPlatformAdmin && <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold">Super Admin controls</h3>
                <p className="mt-1 text-[10px] text-slate-500">Override the case status directly. This action is written to the audit trail.</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select className="field h-9 w-auto text-xs" value={adminStatus} onChange={(event) => setAdminStatus(event.target.value)}>{allStatuses.map((item) => <option key={item} value={item}>{labelFor(item)}</option>)}</select>
                  <button type="button" className="btn-secondary h-9" disabled={busy} onClick={() => void saveAdminStatus()}>Set status</button>
                </div>
              </div>}

              {(() => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const edits = (selected.audit || []).filter((entry: any) => entry.detail && ((Array.isArray(entry.detail.changed_fields) && entry.detail.changed_fields.length) || (entry.detail.before_section && entry.detail.after_section && JSON.stringify(entry.detail.before_section) !== JSON.stringify(entry.detail.after_section))));
                return <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Document change history</h3><span className={`rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${edits.length ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>{edits.length ? `Document content changed ${edits.length} time${edits.length === 1 ? "" : "s"}` : "Document content unchanged since submission"}</span></div>
                  <p className="mt-1 text-[10px] text-slate-500">The official PDF/DOCX header, footer and layout never change. Only content edited by an admin is recorded here with the old value kept for comparison.</p>
                  <div className="mt-2 space-y-2">
                    {edits.length === 0 && <p className="border border-slate-100 bg-slate-50 p-2 text-[10px] text-slate-500">No admin edit has changed the employee details or clearance content.</p>}
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {edits.map((entry: any, index: number) => {
                      const detail = entry.detail || {};
                      const fields: string[] = Array.isArray(detail.changed_fields) ? detail.changed_fields : [];
                      return <details key={`${entry.created_at}-${index}`} className="border border-amber-200 bg-amber-50/40 p-2.5 text-[10px] text-slate-600">
                        <summary className="cursor-pointer font-medium text-slate-800">{formatDateTime(entry.created_at)} · {entry.actor} · {fields.length ? `${fields.length} field(s) changed` : `section ${detail.section || ""} changed`}</summary>
                        <div className="mt-2 space-y-1">
                          {fields.map((key) => <div key={key} className="grid gap-1 border-b border-amber-100 pb-1 sm:grid-cols-[130px_minmax(0,1fr)]"><b className="capitalize text-slate-700">{labelFor(key)}</b><span><span className="text-rose-700 line-through">{String(detail.before_employee?.[key] ?? "—")}</span> → <span className="font-medium text-emerald-800">{String(detail.after_employee?.[key] ?? "—")}</span></span></div>)}
                          {detail.section && detail.before_section && <div className="space-y-1">{Object.keys(detail.after_section || {}).map((key) => String(detail.before_section?.[key] ?? "") !== String(detail.after_section?.[key] ?? "") ? <div key={key} className="grid gap-1 border-b border-amber-100 pb-1 sm:grid-cols-[130px_minmax(0,1fr)]"><b className="capitalize text-slate-700">{labelFor(key)}</b><span><span className="text-rose-700 line-through">{String(detail.before_section?.[key] ?? "—")}</span> → <span className="font-medium text-emerald-800">{String(detail.after_section?.[key] ?? "—")}</span></span></div> : null)}</div>}
                          {detail.reason && <p className="text-slate-500">Reason: {detail.reason}</p>}
                        </div>
                      </details>;
                    })}
                  </div>
                </div>;
              })()}

              {(selected.audit || []).length > 0 && <details className="mt-5 border-t border-slate-100 pt-4">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700">Audit trail ({selected.audit?.length})</summary>
                <div className="mt-2 divide-y divide-slate-100">
                  {(selected.audit || []).map((entry, index) => <div key={`${entry.created_at}-${index}`} className="py-2 text-[10px] text-slate-500"><b className="text-slate-700">{labelFor(entry.action)}</b> · {entry.actor} · {formatDateTime(entry.created_at)}</div>)}
                </div>
              </details>}
            </>}
          </section>
        </div>
      )}

      {view === "cases" && exitWorkflow?.workflow && <div className="mt-4">
        <WorkflowProgressDiagram
          definition={exitWorkflow.workflow.definition}
          nodeStates={exitWorkflow.nodeStates}
          title={selected ? `Clearance progress · ${selected.reference}` : "Employee Exit Clearance workflow"}
          subtitle={selected ? `${selected.employee_name} · current stage ${labelFor(selected.status)}` : "Actual MSI exit clearance stages and current status. Select a case to see its progress."}
          canViewTechnical={Boolean(exitWorkflow.canViewTechnical)}
        />
      </div>}

      {view === "workflow" && isPlatformAdmin && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-sm font-semibold">Clearance workflow board</h2><p className="mt-1 text-[11px] text-slate-500">Every active exit case arranged by its current clearance stage. Select a card to open the case and fill the clearance form.</p></div>
            <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => void loadCases().catch(() => undefined)}><RefreshCw size={13} />Refresh</button>
          </div>
          <div className="grid gap-3 lg:grid-cols-3 xl:grid-cols-6">
            {workflowColumns.map((column) => {
              const items = cases.filter((item) => column.statuses.includes(item.status));
              return <div key={column.key} className="surface flex min-h-[180px] flex-col overflow-hidden">
                <div className="border-b border-slate-100 p-3">
                  <div className="flex items-center justify-between gap-2"><b className="text-[11px] font-semibold text-slate-800">{column.label}</b><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-medium text-slate-600">{items.length}</span></div>
                  <p className="mt-0.5 text-[9px] text-slate-400">{column.hint}</p>
                </div>
                <div className="flex-1 divide-y divide-slate-100">
                  {items.map((item) => <button key={item.reference} type="button" onClick={() => openCaseFromBoard(item.reference)} className="w-full p-3 text-left hover:bg-slate-50">
                    <div className="flex items-center justify-between gap-2"><b className="truncate text-[10px] font-medium text-slate-800">{item.employee_name || "Employee request"}</b><span className={`inline-flex shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-medium ring-1 ring-inset ${statusTone(item.status)}`}>{labelFor(item.status)}</span></div>
                    <div className="mt-1 text-[9px] text-slate-500">{item.reference}</div>
                    <div className="mt-0.5 text-[9px] text-slate-400">{item.employee_code} · {item.department}</div>
                    <div className="mt-1 text-[9px] text-slate-500">Next: {item.next_action}</div>
                  </button>)}
                  {!items.length && <p className="p-4 text-center text-[9px] text-slate-400">No cases at this stage.</p>}
                </div>
              </div>;
            })}
          </div>
        </section>
      )}

      {view === "history" && (
        <section className="surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div><h2 className="text-sm font-semibold">Exit history</h2><p className="mt-1 text-[10px] text-slate-500">Completed, rejected and cancelled exit cases. Download the final forms or open a case to review its record.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field h-8 w-52 pl-8 text-[10px]" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search history" /></div>
              <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => void loadCases("", "").catch(() => undefined)}><RefreshCw size={13} />Refresh</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{["Reference", "Employee", "Department", "Status", "Last updated", "Documents", ""].map((item, index) => <th key={index} className="px-3 py-2 font-medium">{item}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {historyCases.map((item) => <tr key={item.reference} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2 font-medium text-slate-700">{item.reference}</td>
                  <td className="px-3 py-2"><b className="block text-[11px] font-medium text-slate-800">{item.employee_name}</b><small className="text-[9px] text-slate-400">{item.employee_code} · {item.designation}</small></td>
                  <td className="px-3 py-2 text-slate-600">{item.department || "—"}</td>
                  <td className="px-3 py-2"><span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${statusTone(item.status)}`}>{labelFor(item.status)}</span></td>
                  <td className="px-3 py-2 text-slate-500">{formatDate(item.updated_at || item.created_at)}</td>
                  <td className="px-3 py-2"><div className="flex gap-1.5"><a className="btn-secondary h-7 px-2 text-[9px]" href={`/exit-process/document/${encodeURIComponent(item.reference)}`} target="_blank" rel="noreferrer"><FileText size={11} />View</a><a className="btn-secondary h-7 px-2 text-[9px]" href={`/api/exit/cases/${encodeURIComponent(item.reference)}/document.pdf`}><Download size={11} />PDF</a><a className="btn-secondary h-7 px-2 text-[9px]" href={`/api/exit/cases/${encodeURIComponent(item.reference)}/document.docx`}><Download size={11} />DOCX</a></div></td>
                  <td className="px-3 py-2 text-right"><button type="button" className="text-[10px] font-medium text-msi-red hover:underline" onClick={() => openCaseFromBoard(item.reference)}>Open</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          {!historyCases.length && <p className="p-8 text-center text-xs text-slate-400">No closed exit cases found.</p>}
        </section>
      )}

      {view === "invitations" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.5fr)]">
          <section className="surface p-4 sm:p-5">
            <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center bg-rose-50 text-msi-red"><UserPlus size={17} /></span><div><h2 className="text-sm font-semibold">Send exit form invitation</h2><p className="mt-0.5 text-[10px] text-slate-500">Create a one-time secure link for the employee exit form.</p></div></div>
            <button type="button" className="btn-primary mt-4" onClick={() => { setInviteOpen(true); setInviteResult(null); setError(""); setMessage(""); }}><Send size={13} />Create invitation</button>
            <p className="mt-4 text-[10px] leading-4 text-slate-400">Creating a new invitation for the same email revokes older unused links. The link opens the public exit form with the employee name and email pre-filled, and it works only once.</p>
          </section>
          <section className="surface overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div><h2 className="text-sm font-semibold">Invitation history</h2><p className="mt-1 text-[10px] text-slate-500">One-time links sent to employees.</p></div>
              <div className="flex items-center gap-2">
                <div className="relative"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field h-8 w-48 pl-8 text-[10px]" value={invitationSearch} onChange={(event) => setInvitationSearch(event.target.value)} placeholder="Search invitations" /></div>
                <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => void loadInvitations().catch(() => undefined)}><RefreshCw size={13} />Refresh</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{["Employee", "Status", "Email", "Expires", "Case", ""].map((item) => <th key={item} className="px-3 py-2 font-medium">{item}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleInvitations.map((item) => <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2"><b className="block text-[11px] font-medium text-slate-800">{item.employee_name}</b><small className="text-[9px] text-slate-400">{item.employee_email}</small></td>
                    <td className="px-3 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${statusTone(item.state)}`}>{labelFor(item.state)}</span></td>
                    <td className="px-3 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${statusTone(item.email_status)}`}>{labelFor(item.email_status)}</span>{item.email_last_error && <span className="mt-0.5 block max-w-48 truncate text-[9px] text-rose-600" title={item.email_last_error}>{item.email_last_error}</span>}</td>
                    <td className="px-3 py-2 text-slate-500">{formatDateTime(item.expires_at)}</td>
                    <td className="px-3 py-2">{item.case_reference ? <button type="button" className="text-[10px] font-medium text-msi-red hover:underline" onClick={() => openCaseFromBoard(item.case_reference)}>{item.case_reference}</button> : "—"}</td>
                    <td className="px-3 py-2 text-right">{item.state === "active" && <button type="button" className="btn-secondary h-7 px-2 text-[9px]" disabled={busy} onClick={() => void revokeInvitation(item.id)}>Revoke</button>}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            {!visibleInvitations.length && <p className="p-8 text-center text-xs text-slate-400">No exit form invitations yet.</p>}
          </section>
        </div>
      )}

      {view === "report" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-sm font-semibold">Exit report</h2><p className="mt-1 text-[10px] text-slate-500">Exit cases by status and department. Download the full list as CSV.</p></div>
            <div className="flex flex-wrap gap-2">
              <a className="btn-secondary h-8 text-[10px]" href="/api/exit/report.csv"><Download size={13} />Download CSV</a>
              <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => void loadReport().catch(() => undefined)}><RefreshCw size={13} />Refresh</button>
            </div>
          </div>
          {report && <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="surface px-4 py-3"><div className="text-xl font-semibold text-slate-900">{report.total}</div><div className="mt-0.5 text-[10px] text-slate-500">Total cases</div></div>
              <div className="surface px-4 py-3"><div className="text-xl font-semibold text-emerald-700">{report.counts.completed || 0}</div><div className="mt-0.5 text-[10px] text-slate-500">Completed</div></div>
              <div className="surface px-4 py-3"><div className="text-xl font-semibold text-blue-700">{Object.entries(report.counts).filter(([key]) => !closedStatuses.has(key)).reduce((sum, [, count]) => sum + count, 0)}</div><div className="mt-0.5 text-[10px] text-slate-500">In progress</div></div>
              <div className="surface px-4 py-3"><div className="text-xl font-semibold text-rose-700">{(report.counts.rejected || 0) + (report.counts.cancelled || 0)}</div><div className="mt-0.5 text-[10px] text-slate-500">Rejected or cancelled</div></div>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="surface overflow-hidden">
                <div className="border-b border-slate-100 p-4"><h3 className="text-sm font-semibold">By status</h3></div>
                <table className="w-full text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Cases</th></tr></thead><tbody className="divide-y divide-slate-100">{Object.entries(report.counts).map(([key, count]) => <tr key={key}><td className="px-3 py-2 text-slate-600">{labelFor(key)}</td><td className="px-3 py-2 font-medium text-slate-800">{count}</td></tr>)}</tbody></table>
              </div>
              <div className="surface overflow-hidden">
                <div className="border-b border-slate-100 p-4"><h3 className="text-sm font-semibold">By department</h3></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2 font-medium">Department</th><th className="px-3 py-2 font-medium">Total</th><th className="px-3 py-2 font-medium">Active</th><th className="px-3 py-2 font-medium">Completed</th></tr></thead><tbody className="divide-y divide-slate-100">{report.departments.map((row) => <tr key={row.department}><td className="px-3 py-2 text-slate-600">{row.department}</td><td className="px-3 py-2 text-slate-800">{row.total}</td><td className="px-3 py-2 text-blue-700">{row.active}</td><td className="px-3 py-2 text-emerald-700">{row.completed}</td></tr>)}</tbody></table></div>
                {!report.departments.length && <p className="p-6 text-center text-xs text-slate-400">No cases yet.</p>}
              </div>
            </div>
            <div className="surface overflow-x-auto">
              <div className="border-b border-slate-100 p-4"><h3 className="text-sm font-semibold">Recent exit cases</h3></div>
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{["Reference", "Employee", "Department", "Status", "Updated"].map((item) => <th key={item} className="px-3 py-2 font-medium">{item}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">{report.cases.map((item) => <tr key={item.reference}><td className="px-3 py-2 font-medium text-slate-700">{item.reference}</td><td className="px-3 py-2 text-slate-700">{item.employee_name}<small className="block text-[9px] text-slate-400">{item.employee_code}</small></td><td className="px-3 py-2 text-slate-600">{item.department || "—"}</td><td className="px-3 py-2"><span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${statusTone(item.status)}`}>{labelFor(item.status)}</span></td><td className="px-3 py-2 text-slate-500">{formatDate(item.updated_at || item.created_at)}</td></tr>)}</tbody>
              </table>
            </div>
          </>}
        </section>
      )}

      {view === "email" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex flex-wrap gap-2">
            {([["templates", "Templates"], ["deliveries", "Delivery log"], ["settings", "SMTP & Outlook setup"]] as const).map(([key, label]) => <button key={key} type="button" onClick={() => { setEmailTab(key); setError(""); setMessage(""); }} className={`border-b-2 px-3 py-2 text-xs ${emailTab === key ? "border-msi-red font-semibold text-msi-red" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>)}
          </div>
          <p className="text-[10px] text-slate-400">Admin only · department admin and DSA admin</p>
        </div>
      )}

      {view === "email" && !isExitAdmin && <section className="surface max-w-xl p-6 text-sm text-slate-600"><b className="block text-base text-slate-800">Email settings are restricted</b><p className="mt-2 text-xs text-slate-500">Only department admin, HR admin and DSA admin can manage email templates and delivery settings.</p></section>}

      {view === "email" && emailTab === "templates" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(260px,0.7fr)_minmax(0,1.4fr)]">
          <section className="surface overflow-hidden">
            <div className="border-b border-slate-100 p-3">
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Email templates</h2><button type="button" className="btn-secondary h-7 text-[10px]" onClick={() => setShowNewTemplate(!showNewTemplate)}>{showNewTemplate ? "Close" : "+ New template"}</button></div>
              <p className="mt-1 text-[10px] text-slate-500">Every workflow notification email template. You can edit or create templates.</p>
              <div className="relative mt-2"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field h-8 pl-8 text-[10px]" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="Search templates" /></div>
            </div>
            <div className="max-h-[520px] divide-y divide-slate-100 overflow-y-auto">
              {visibleTemplates.map((item) => <button key={item.event} type="button" onClick={() => setTemplateDraft(item)} className={`w-full px-4 py-2.5 text-left text-xs hover:bg-slate-50 ${templateDraft?.event === item.event ? "bg-rose-50/70 font-semibold text-msi-red" : "text-slate-700"}`}>
                <span className="block">{item.label || labelFor(item.event)}</span>
                <span className="mt-0.5 block truncate text-[9px] font-normal text-slate-400">{item.event}</span>
              </button>)}
            </div>
          </section>
          <section className="surface p-4 sm:p-6">
            {showNewTemplate && <div className="mb-5 border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold text-slate-800">Create a new email template</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <label><span className="field-label">Event key (lowercase, no spaces)</span><input className="field" placeholder="e.g. reminder_weekly" value={newTemplate.event} onChange={(event) => setNewTemplate({ ...newTemplate, event: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} /></label>
                <label><span className="field-label">Subject</span><input className="field" placeholder="Email subject" value={newTemplate.subject} onChange={(event) => setNewTemplate({ ...newTemplate, subject: event.target.value })} /></label>
                <label className="sm:col-span-2"><span className="field-label">Message</span><textarea className="field min-h-20 py-2 font-mono text-[11px]" placeholder="Write the email message. You can use placeholders like {{employee_name}}." value={newTemplate.body} onChange={(event) => setNewTemplate({ ...newTemplate, body: event.target.value })} /></label>
              </div>
              <button type="button" className="btn-primary mt-3 h-8 text-[10px]" disabled={busy} onClick={() => void createTemplate()}>Create template</button>
            </div>}
            {templateDraft ? <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="text-sm font-semibold">{templateDraft.label || labelFor(templateDraft.event)}</h2><p className="mt-1 text-[10px] text-slate-500">Event: {templateDraft.event}{templateDraft.updated_at ? ` · Updated ${formatDateTime(templateDraft.updated_at)}` : ""}</p></div>
                {!templateDraft.is_custom && <button type="button" className="btn-secondary h-8 text-[10px]" disabled={busy} onClick={() => void resetTemplate()}><RotateCcw size={12} />Reset to default</button>}
              </div>
              <p className="mt-3 text-[10px] leading-4 text-slate-500">Placeholders: <code>{"{{employee_name}}"}</code>, <code>{"{{reference}}"}</code>, <code>{"{{employee_code}}"}</code>, <code>{"{{status}}"}</code>, <code>{"{{pending_action}}"}</code>, <code>{"{{case_link}}"}</code>, <code>{"{{reason}}"}</code>, <code>{"{{invitation_link}}"}</code>, <code>{"{{expires_at}}"}</code>, <code>{"{{recipient_name}}"}</code>.</p>
              <label className="field-label mt-4" htmlFor="exit-template-subject">Subject</label>
              <input id="exit-template-subject" className="field" value={templateDraft.subject} onChange={(event) => setTemplateDraft({ ...templateDraft, subject: event.target.value })} />
              <label className="field-label mt-4" htmlFor="exit-template-body">Message (plain text)</label>
              <textarea id="exit-template-body" className="field min-h-40 py-2 font-mono text-[11px]" value={templateDraft.body} onChange={(event) => setTemplateDraft({ ...templateDraft, body: event.target.value })} />
              <label className="field-label mt-4" htmlFor="exit-template-html">HTML design (optional)</label>
              <p className="mb-1 text-[9px] text-slate-400">Paste or write HTML for a designed email. Leave it empty to send plain text. Placeholders like {"{{employee_name}}"} work in HTML too.</p>
              <textarea id="exit-template-html" className="field min-h-36 py-2 font-mono text-[11px]" placeholder={'<div style="font-family:Arial"><h2>MSI Exit Process</h2><p>Hello {{employee_name}},</p></div>'} value={templateDraft.html_body || ""} onChange={(event) => setTemplateDraft({ ...templateDraft, html_body: event.target.value })} />
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn-primary" disabled={busy} onClick={() => void saveTemplate()}>{busy ? "Saving…" : "Save template"}</button>
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => void loadTemplates().catch(() => undefined)}><RefreshCw size={13} />Reload</button>
              </div>
              <div className="mt-5 border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold text-slate-800">Email preview</h3><span className="text-[9px] text-slate-500">Sample data shown</span></div>
                <p className="mt-2 text-[10px] text-slate-500"><b className="text-slate-700">To:</b> {emailSettings?.event_recipients?.[templateDraft.event] || "Default recipients (employee + HR/DSA admins)"}</p>
                <p className="mt-1 text-[10px] text-slate-500"><b className="text-slate-700">Subject:</b> {renderPreview(templateDraft.subject)}</p>
                <div className="mt-2 overflow-hidden border border-slate-200 bg-white">
                  {templateDraft.html_body?.trim() ? <iframe title="Email HTML preview" sandbox="" srcDoc={renderPreview(templateDraft.html_body)} className="h-64 w-full" /> : <pre className="max-h-64 overflow-auto whitespace-pre-wrap p-3 font-sans text-[11px] leading-5 text-slate-700">{renderPreview(templateDraft.body)}</pre>}
                </div>
              </div>
            </> : <p className="text-xs text-slate-400">Choose a template from the list.</p>}
          </section>
        </div>
      )}

      {view === "email" && emailTab === "settings" && isExitAdmin && (!settingsDraft ? <section className="surface p-6 text-xs text-slate-400">Loading email settings…</section> : <section className="space-y-4">
        <div className="surface p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Live email setup (Outlook / Microsoft 365 / Gmail)</h2>
          <p className="mt-1 text-[11px] text-slate-500">Follow these simple steps. No technical knowledge is needed.</p>
          <ol className="mt-3 list-decimal space-y-1 border border-slate-100 bg-slate-50 p-3 pl-6 text-[11px] leading-5 text-slate-600">
            <li>Choose your email provider: <b>Outlook / Microsoft 365</b> uses server <b>smtp.office365.com</b>, port <b>587</b>. Gmail uses <b>smtp.gmail.com</b>, port <b>587</b>.</li>
            <li>Enter the email address of the account that will send emails (for example hr@msi.com.np).</li>
            <li>Enter the password or app password for that mailbox. For Gmail, create an App Password in Google Account security settings.</li>
            <li>Turn on "Enable live email sending" and save. Then click "Send test email" to confirm it works.</li>
            <li>Use "Send to these addresses" per event to control exactly who receives each email. Leave it empty to send to the default list (employee + HR/DSA admins).</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => setSettingsDraft({ ...settingsDraft, smtp_host: "smtp.office365.com", smtp_port: 587, smtp_secure: false })}>Use Outlook / Microsoft 365</button>
            <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => setSettingsDraft({ ...settingsDraft, smtp_host: "smtp.gmail.com", smtp_port: 587, smtp_secure: false })}>Use Gmail</button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={settingsDraft.enabled} onChange={(event) => setSettingsDraft({ ...settingsDraft, enabled: event.target.checked })} /><b>Enable live email sending</b></label>
            <label><span className="field-label">SMTP server (host)</span><input className="field" placeholder="smtp.office365.com" value={settingsDraft.smtp_host} onChange={(event) => setSettingsDraft({ ...settingsDraft, smtp_host: event.target.value })} /></label>
            <label><span className="field-label">Port</span><input className="field" type="number" value={settingsDraft.smtp_port} onChange={(event) => setSettingsDraft({ ...settingsDraft, smtp_port: Number(event.target.value) || 587 })} /></label>
            <label><span className="field-label">Sender email address</span><input className="field" type="email" placeholder="hr@msi.com.np" value={settingsDraft.smtp_user} onChange={(event) => setSettingsDraft({ ...settingsDraft, smtp_user: event.target.value })} /></label>
            <label><span className="field-label">Password / app password {settingsDraft.has_password ? "(saved — leave empty to keep)" : ""}</span><input className="field" type="password" value={settingsDraft.smtp_password || ""} onChange={(event) => setSettingsDraft({ ...settingsDraft, smtp_password: event.target.value })} /></label>
            <label><span className="field-label">From name and address</span><input className="field" placeholder="MSI HR & Admin <hr@msi.com.np>" value={settingsDraft.mail_from} onChange={(event) => setSettingsDraft({ ...settingsDraft, mail_from: event.target.value })} /></label>
            <label className="flex items-center gap-2 pt-5 text-xs text-slate-700"><input type="checkbox" checked={settingsDraft.smtp_secure} onChange={(event) => setSettingsDraft({ ...settingsDraft, smtp_secure: event.target.checked })} />Use SSL (port 465)</label>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" className="btn-primary" disabled={busy} onClick={() => void saveEmailSettings()}>{busy ? "Saving…" : "Save email settings"}</button>
            <label className="min-w-[220px] flex-1"><span className="field-label">Test email address</span><input className="field h-9" type="email" placeholder="your.email@msi.com.np" value={testEmailTo} onChange={(event) => setTestEmailTo(event.target.value)} /></label>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => void sendTestEmail()}><Send size={13} />Send test email</button>
          </div>
          {emailSettings?.updated_at && <p className="mt-2 text-[10px] text-slate-400">Last saved {formatDateTime(emailSettings.updated_at)}{emailSettings.updated_by ? ` by ${emailSettings.updated_by}` : ""}.</p>}
        </div>
        <div className="surface overflow-hidden">
          <div className="border-b border-slate-100 p-4"><h2 className="text-sm font-semibold">Who receives each email</h2><p className="mt-1 text-[10px] text-slate-500">Set recipient addresses for each event (comma separated). Leave empty for the default recipients. Untick an event to stop sending it.</p></div>
          <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
            {templates.map((item) => {
              const disabled = settingsDraft.events_disabled.includes(item.event);
              return <div key={item.event} className="grid gap-2 p-3 sm:grid-cols-[220px_minmax(0,1fr)_90px] sm:items-center">
                <div><b className="block text-[11px] text-slate-800">{item.label || labelFor(item.event)}</b><span className="text-[9px] text-slate-400">{item.event}</span></div>
                <input className="field h-8 text-[11px]" placeholder="Default recipients" value={settingsDraft.event_recipients[item.event] || ""} onChange={(event) => setSettingsDraft({ ...settingsDraft, event_recipients: { ...settingsDraft.event_recipients, [item.event]: event.target.value } })} />
                <label className="flex items-center gap-1.5 text-[10px] text-slate-600"><input type="checkbox" checked={!disabled} onChange={() => setSettingsDraft({ ...settingsDraft, events_disabled: disabled ? settingsDraft.events_disabled.filter((key) => key !== item.event) : [...settingsDraft.events_disabled, item.event] })} />Send</label>
              </div>;
            })}
          </div>
          <div className="border-t border-slate-100 p-3"><button type="button" className="btn-primary h-8 text-[10px]" disabled={busy} onClick={() => void saveEmailSettings()}>Save recipient rules</button></div>
        </div>
      </section>)}

      {view === "email" && emailTab === "deliveries" && (
        <section className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(["sent", "pending", "failed", "skipped"] as const).map((key) => <div key={key} className="surface px-4 py-3"><div className={`text-xl font-semibold ${key === "failed" && deliverySummary[key] ? "text-rose-700" : key === "sent" ? "text-emerald-700" : key === "pending" ? "text-amber-700" : "text-slate-700"}`}>{deliverySummary[key] || 0}</div><div className="mt-0.5 text-[10px] text-slate-500">{labelFor(key)}</div></div>)}
          </div>
          <section className="surface overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
              <div><h2 className="text-sm font-semibold">Email delivery history</h2><p className="mt-1 text-[10px] text-slate-500">Every notification email and its delivery status. Retry failed emails after SMTP is fixed.</p></div>
              <div className="flex flex-wrap items-center gap-2">
                <select className="field h-8 w-auto text-[10px]" value={deliveryFilter} onChange={(event) => setDeliveryFilter(event.target.value)}>
                  <option value="">All statuses</option><option value="sent">Sent</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="skipped">Skipped</option>
                </select>
                <button type="button" className="btn-secondary h-8 text-[10px]" disabled={busy} onClick={() => void retryFailedDeliveries()}><Send size={12} />Retry all failed</button>
                <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => void loadDeliveries().catch(() => undefined)}><RefreshCw size={13} />Refresh</button>
              </div>
            </div>
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{["Created", "Reference", "Event", "Recipient", "Subject", "Status", "Attempts", "Error", ""].map((item) => <th key={item} className="px-3 py-2 font-medium">{item}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {deliveries.map((item) => <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-3 py-2 text-slate-500">{formatDateTime(item.created_at)}</td>
                  <td className="px-3 py-2 font-medium text-slate-700">{item.reference || "—"}</td>
                  <td className="px-3 py-2 text-slate-600">{item.event_label || labelFor(item.event)}</td>
                  <td className="px-3 py-2 text-slate-600">{item.recipient}</td>
                  <td className="max-w-56 truncate px-3 py-2 text-slate-600" title={item.subject}>{item.subject}</td>
                  <td className="px-3 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-medium ring-1 ring-inset ${statusTone(item.status)}`}>{labelFor(item.status)}</span></td>
                  <td className="px-3 py-2 text-slate-500">{item.attempts}</td>
                  <td className="max-w-56 truncate px-3 py-2 text-rose-700" title={item.last_error}>{item.last_error || "—"}</td>
                  <td className="px-3 py-2 text-right">{(item.status === "failed" || item.status === "pending") && <button type="button" className="btn-secondary h-7 px-2 text-[9px]" disabled={busy} onClick={() => void retryDelivery(item.id)}>Retry</button>}</td>
                </tr>)}
              </tbody>
            </table>
            {!deliveries.length && <p className="p-8 text-center text-xs text-slate-400">No email deliveries recorded yet.</p>}
          </section>
        </section>
      )}

      {view === "control" && (
        (isExitAdmin && workflow && workflowDraft) ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-sm font-semibold">Workflow configuration</h2><p className="mt-1 text-[10px] text-slate-500">Clearance stages, disabled stages and stage roles. {isPlatformAdmin ? "As DSA Super Admin you can edit and publish these settings." : "View only. Only DSA Super Admin can edit workflow steps and permissions."}{workflow.updated_at ? ` Published ${formatDateTime(workflow.updated_at)}${workflow.updated_by ? ` by ${workflow.updated_by}` : ""}.` : " Using the default workflow."}</p></div>
              <button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => void loadWorkflow().catch(() => undefined)}><RefreshCw size={13} />Reload</button>
            </div>
            <fieldset disabled={!isPlatformAdmin} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="surface overflow-hidden">
                <div className="border-b border-slate-100 p-4"><h3 className="text-sm font-semibold">Stages and groups</h3><p className="mt-1 text-[10px] text-slate-500">Disable a stage to skip it in the clearance workflow.</p></div>
                <div className="divide-y divide-slate-100">
                  {workflowDraft.groups.map((group) => <div key={group.id} className="p-4">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{group.id}</span>
                      <input className="field h-8 text-xs" value={group.label || ""} placeholder="Group name" onChange={(event) => updateWorkflowDraft((current) => ({ ...current, groups: current.groups.map((item) => item.id === group.id ? { ...item, label: event.target.value } : item) }))} />
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {group.stages.map((stageKey) => {
                        const stage = workflow.stages.find((item) => item.key === stageKey);
                        const disabled = workflowDraft.disabled_stages.includes(stageKey);
                        return <label key={stageKey} className={`flex items-center gap-2 border px-3 py-2 text-xs ${disabled ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-slate-700"}`}>
                          <input type="checkbox" checked={disabled} onChange={() => toggleDisabledStage(stageKey)} />
                          <span className="flex-1">{stage?.label || labelFor(stageKey)}</span>
                          <span className="text-[9px] text-slate-400">{disabled ? "Disabled" : "Active"}</span>
                        </label>;
                      })}
                    </div>
                  </div>)}
                </div>
              </div>
              <div className="surface overflow-hidden">
                <div className="border-b border-slate-100 p-4"><h3 className="text-sm font-semibold">Stage roles</h3><p className="mt-1 text-[10px] text-slate-500">Role responsible for each clearance stage.</p></div>
                <div className="divide-y divide-slate-100">
                  {workflow.stages.map((stage) => <div key={stage.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div><b className="block text-xs font-medium text-slate-800">{stage.label}</b><span className="text-[9px] text-slate-400">{stage.key}</span></div>
                    <select className="field h-8 w-44 text-[10px]" value={workflowDraft.stage_roles[stage.key] || ""} onChange={(event) => updateWorkflowDraft((current) => ({ ...current, stage_roles: { ...current.stage_roles, [stage.key]: event.target.value } }))}>{roleOptions.map((role) => <option key={role} value={role}>{labelFor(role)}</option>)}</select>
                  </div>)}
                </div>
                <div className="border-t border-slate-100 p-4">
                  <h3 className="text-xs font-semibold text-slate-700">Form visibility roles</h3>
                  <p className="mt-1 text-[10px] text-slate-500">Roles allowed to see the complete exit form.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {roleOptions.map((role) => {
                      const checked = workflowDraft.form_roles.includes(role);
                      return <label key={role} className={`flex cursor-pointer items-center gap-1.5 border px-2 py-1 text-[10px] ${checked ? "border-rose-200 bg-rose-50 text-msi-red" : "border-slate-200 text-slate-600"}`}>
                        <input type="checkbox" checked={checked} onChange={() => updateWorkflowDraft((current) => ({ ...current, form_roles: checked ? current.form_roles.filter((item) => item !== role) : [...current.form_roles, role] }))} />
                        {labelFor(role)}
                      </label>;
                    })}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" disabled={busy || !isPlatformAdmin} onClick={() => void publishWorkflow()}>{busy ? "Publishing…" : "Publish workflow"}</button>
              <button type="button" className="btn-secondary" disabled={busy || !isPlatformAdmin} onClick={() => setWorkflowDraft(JSON.parse(JSON.stringify(workflow.configuration)) as WorkflowConfig)}>Discard changes</button>
            </div>
            </fieldset>
          </section>
        ) : (
          <section className="surface max-w-xl p-6 text-sm text-slate-600">
            <b className="block text-base text-slate-800">Workflow view is loading</b>
            <p className="mt-2 text-xs text-slate-500">Sign in as HR/DSA admin to view the workflow permissions.</p>
          </section>
        )
      )}

      {inviteOpen && <div className="fixed inset-0 z-[95] grid place-items-center bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setInviteOpen(false); setInviteResult(null); } }}>
        <section role="dialog" aria-modal="true" aria-label="Create exit form invitation" className="relative w-full max-w-md border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
          <button type="button" aria-label="Close invitation popup" onClick={() => { setInviteOpen(false); setInviteResult(null); }} className="absolute right-3 top-3 grid h-8 w-8 place-items-center text-slate-400 hover:bg-slate-50">✕</button>
          <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center bg-rose-50 text-msi-red"><UserPlus size={17} /></span><div><h2 className="text-sm font-semibold">Send exit form invitation</h2><p className="mt-0.5 text-[10px] text-slate-500">Create a one-time secure link for the employee exit form.</p></div></div>
          {inviteResult ? <div className="mt-4 border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
            <p><b>{inviteResult.employee_name}</b> · {inviteResult.employee_email}</p>
            <p className="mt-1">Email status: <b className="capitalize">{inviteResult.email_status}</b>{inviteResult.email_last_error ? ` (${inviteResult.email_last_error})` : ""}</p>
            {inviteResult.invitation_url && <div className="mt-2">
              <p className="text-slate-500">Secure one-time link (valid until {formatDateTime(inviteResult.expires_at)}):</p>
              <code className="mt-1 block break-all bg-white p-2 text-[10px] text-slate-700 ring-1 ring-slate-200">{inviteResult.invitation_url}</code>
              <button type="button" className="btn-secondary mt-2 h-7 text-[10px]" onClick={() => void navigator.clipboard?.writeText(inviteResult.invitation_url || "")}>Copy link</button>
            </div>}
            <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn-secondary h-8 text-[10px]" onClick={() => { setInviteResult(null); setInviteName(""); setInviteEmail(""); }}>Send another</button><button type="button" className="btn-primary h-8 text-[10px]" onClick={() => { setInviteOpen(false); setInviteResult(null); }}>Done</button></div>
          </div> : <form className="mt-4 space-y-3" onSubmit={(event) => void createInvitation(event)}>
            <label><span className="field-label">Employee name *</span><input className="field" required minLength={2} maxLength={160} value={inviteName} onChange={(event) => setInviteName(event.target.value)} placeholder="Full name" /></label>
            <label><span className="field-label">Employee email *</span><input className="field" type="email" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="name@company.com" /></label>
            <button type="submit" className="btn-primary" disabled={busy}><Send size={13} />{busy ? "Creating…" : "Create invitation"}</button>
          </form>}
        </section>
      </div>}
    </section>
  );
}
