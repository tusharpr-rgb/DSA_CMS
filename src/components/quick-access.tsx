"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Building2, ChevronLeft, ChevronRight, RefreshCw, Search, ShieldCheck, UserRound } from "lucide-react";

type QuickUser = { id: string; name: string; email: string; role_key: string; role_name: string; department_code: string | null; department_name: string | null; status: string };

const roleLabels: Record<string, string> = { super_admin: "Super Admin", director: "Director", department_head: "Department Head", department_admin: "Department Admin", management_reviewer: "Management Reviewer", employee: "Team Member" };
const PAGE_SIZE = 25;

export function QuickAccessPanel() {
  const [users, setUsers] = useState<QuickUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [opening, setOpening] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/auth/quick-access", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Users could not be loaded.");
      setUsers(data);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Users could not be loaded."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function openAs(user: QuickUser) {
    setOpening(user.id); setError("");
    try {
      const response = await fetch("/api/auth/quick-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: user.id, departmentCode: user.department_code || "" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Access could not be opened.");
      window.location.assign("/");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Access could not be opened."); setOpening(""); }
  }

  const departments = useMemo(() => {
    const map = new Map<string, string>();
    for (const user of users) map.set(user.department_code || "PLATFORM", user.department_name || "Platform / Company wide");
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [users]);
  const roles = useMemo(() => [...new Set(users.map((user) => user.role_key))].sort(), [users]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      if (departmentFilter !== "all" && (user.department_code || "PLATFORM") !== departmentFilter) return false;
      if (roleFilter !== "all" && user.role_key !== roleFilter) return false;
      return !query || [user.name, user.email, user.role_key, user.department_code, user.department_name].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [users, search, departmentFilter, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [search, departmentFilter, roleFilter]);

  return <div className="space-y-4">
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#d71920]">Super Admin only</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Quick user access</h1>
        <p className="mt-1 text-xs text-slate-500">Open any department user&apos;s workspace to check access, problems and changes. Every quick access is recorded in the audit log, and a banner lets you return to Super Admin.</p>
      </div>
      <button onClick={() => void load()} className="btn-secondary h-9"><RefreshCw size={13} className={loading ? "animate-spin" : ""}/> Refresh</button>
    </div>

    <section className="surface overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, role or department…" className="h-9 w-full border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-slate-400"/>
        </div>
        <select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)} className="field h-9 w-auto text-[11px]">
          <option value="all">All departments ({users.length})</option>
          {departments.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
        <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className="field h-9 w-auto text-[11px]">
          <option value="all">All roles</option>
          {roles.map((role) => <option key={role} value={role}>{roleLabels[role] || role}</option>)}
        </select>
      </div>
      <div className="max-h-[62vh] overflow-auto">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase text-slate-500">
            <tr>{["User", "Email", "Department", "Role", "Status", ""].map((label) => <th key={label} className="border-b border-slate-200 px-3 py-2.5 font-medium">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">Loading users…</td></tr>
              : !pageRows.length ? <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">No users match this search.</td></tr>
              : pageRows.map((user) => <tr key={user.id} className="hover:bg-slate-50/70">
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600"><UserRound size={13}/></span>
                    <b className="truncate text-[11px] font-medium text-slate-800">{user.name}</b>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[11px] text-slate-600">{user.email}</td>
                <td className="px-3 py-2.5 text-[11px] text-slate-600"><span className="inline-flex items-center gap-1"><Building2 size={11} className="text-slate-400"/>{user.department_name || "Platform / Company wide"}</span></td>
                <td className="px-3 py-2.5"><span className={`inline-flex border px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide ${user.role_key === "department_head" || user.role_key === "super_admin" ? "border-rose-200 bg-rose-50 text-[#b81720]" : "border-slate-200 bg-slate-50 text-slate-600"}`}>{roleLabels[user.role_key] || user.role_key}</span></td>
                <td className="px-3 py-2.5"><span className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-medium ${user.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{user.status}</span></td>
                <td className="px-3 py-2.5 text-right"><button onClick={() => void openAs(user)} disabled={opening === user.id} className="btn-primary h-7 px-2.5 text-[10px]">{opening === user.id ? "Opening…" : <>Open <ArrowRight size={11}/></>}</button></td>
              </tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 text-[10px] text-slate-500">
        <span>Showing {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length} users</span>
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-secondary h-7 px-2 text-[10px]" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={12}/>Prev</button>
          <span className="px-1">Page {currentPage} / {totalPages}</span>
          <button type="button" className="btn-secondary h-7 px-2 text-[10px]" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next<ChevronRight size={12}/></button>
        </div>
      </div>
    </section>
    <p className="flex items-center gap-1.5 text-[10px] text-slate-400"><ShieldCheck size={12}/> Quick access keeps a secure Super Admin session cookie so you can return without signing in again.</p>
    {error && <div role="alert" className="fixed right-4 top-4 z-[95] flex w-[min(400px,calc(100vw-2rem))] items-start gap-3 border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-xl"><span className="min-w-0 flex-1">{error}</span><button type="button" onClick={() => setError("")} className="shrink-0">✕</button></div>}
  </div>;
}

export function ImpersonationBanner({ name, department, adminName }: { name: string; department: string; adminName: string }) {
  return <div className="sticky top-0 z-[70] flex flex-wrap items-center justify-between gap-2 bg-[#b81720] px-4 py-2 text-[11px] font-medium text-white">
    <span>Viewing as <b>{name}</b>{department ? ` · ${department}` : ""} — opened by Super Admin {adminName}. Changes you make are audited.</span>
    <form action="/api/auth/return-admin" method="post"><button className="border border-white/40 bg-white/10 px-3 py-1 text-[10px] font-semibold hover:bg-white/20">Return to Super Admin</button></form>
  </div>;
}
