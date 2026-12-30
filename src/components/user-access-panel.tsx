"use client";

import { FormEvent, useEffect, useState } from "react";
import { ShieldCheck, UserPlus, Users } from "lucide-react";
import { useToast } from "@/components/common/toast-provider";

type DepartmentOption = { code: string; name: string };
type AccessRow = { id: string; name: string; email: string; status: string; role_key: string; department: string | null; department_code: string | null };
type ExitAccessRow = { id: string; name: string; email: string; status: string; has_exit_access: boolean };

export function UserAccessPanel({ isDemo, departments = [], isPlatformAdmin = false, canManageDepartmentUsers = false, currentDepartmentCode = "HRA", currentUserId = "" }: { isDemo: boolean; departments?: DepartmentOption[]; isPlatformAdmin?: boolean; canManageDepartmentUsers?: boolean; currentDepartmentCode?: string; currentUserId?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<AccessRow[]>([]);
  const [exitAccessUsers, setExitAccessUsers] = useState<ExitAccessRow[]>([]);
  const [exitAccessSearch, setExitAccessSearch] = useState("");

  async function loadUsers() {
    if (isDemo) return;
    const response = await fetch("/api/platform/users");
    if (response.ok) setUsers(await response.json());
  }

  async function loadExitAccessUsers() {
    if (isDemo || (!isPlatformAdmin && (currentDepartmentCode.toUpperCase() !== "HRA" || !canManageDepartmentUsers))) return;
    try {
      const response = await fetch("/api/platform/users/exit-access", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Exit Process access could not be loaded.");
      setExitAccessUsers(result);
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Exit Process access could not be loaded.", "error");
    }
  }

  useEffect(() => { void loadUsers(); void loadExitAccessUsers(); }, []);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    if (isDemo) {
      toast.push("Connect the database to provision company accounts.", "info");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch("/api/platform/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), email: data.get("email"), password: data.get("password"), roleKey: data.get("roleKey"), departmentCode: data.get("departmentCode") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Account could not be created.");
      form.reset();
      toast.push(`Account created for ${result.name}. Role: ${String(result.role).replaceAll("_", " ")}${result.departmentCode ? ` in ${result.departmentCode}` : " (platform-wide)"}.`, "success");
      await loadUsers();
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Account could not be created.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(user: AccessRow) {
    try {
      const status = user.status === "active" ? "disabled" : "active";
      const response = await fetch(`/api/platform/users/${user.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Account status could not be updated.");
      toast.push(`${user.name} account ${status}.`, "success");
      await loadUsers();
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Account status could not be updated.", "error");
    }
  }

  async function resetAuthenticator(user: AccessRow) {
    try {
      const response = await fetch(`/api/platform/users/${user.id}/mfa/reset`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ departmentCode: currentDepartmentCode }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Authenticator enrollment could not be reset.");
      toast.push(result.reset ? `${currentDepartmentCode} Authenticator reset for ${user.name}; they will enroll it again on next sign-in.` : `${user.name} has no ${currentDepartmentCode} Authenticator enrollment.`, result.reset ? "success" : "info");
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Authenticator could not be reset.", "error");
    }
  }

  async function changeRole(user: AccessRow, roleKey: string) {
    try {
      const response = await fetch(`/api/platform/users/${user.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roleKey, departmentCode: user.department_code || currentDepartmentCode, currentIsGlobal: user.department_code === null }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Role could not be changed.");
      toast.push(`${user.name} role updated to ${roleKey.replaceAll("_", " ")}.`, "success");
      await loadUsers();
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Role could not be changed.", "error");
    }
  }

  async function changeExitAccess(user: ExitAccessRow) {
    setBusy(true);
    const enabled = !user.has_exit_access;
    try {
      const response = await fetch("/api/platform/users/exit-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, enabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Exit Process access could not be updated.");
      setExitAccessUsers((current) => current.map((item) => item.id === user.id ? { ...item, has_exit_access: enabled } : item));
      toast.push(`${user.name} ${enabled ? "can access Exit Process after switching to HRA (complete HRA Authenticator setup if prompted)." : "no longer has delegated Exit Process access."}`, "success");
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Exit Process access could not be updated.", "error");
    } finally {
      setBusy(false);
    }
  }

  const visibleExitAccessUsers = exitAccessUsers.filter((user) =>
    `${user.name} ${user.email}`.toLowerCase().includes(exitAccessSearch.trim().toLowerCase()),
  );
  const canManageExitAccess = isPlatformAdmin || (currentDepartmentCode.toUpperCase() === "HRA" && canManageDepartmentUsers);

  return (
    <div className="anim-fade-up grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="surface p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center bg-rose-50 text-msi-red"><UserPlus size={17} /></span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Provision account &amp; role</h2>
            <p className="mt-1 text-[11px] text-slate-500">Department heads are scoped to one workspace. Director and Super Admin accounts have platform-wide access.</p>
          </div>
        </div>
        <form onSubmit={createAccount} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><label className="field-label" htmlFor="new-user-name">Full name</label><input id="new-user-name" name="name" className="field" minLength={2} maxLength={120} required /></div>
          <div><label className="field-label" htmlFor="new-user-email">Company email</label><input id="new-user-email" name="email" className="field" type="email" required /></div>
          <div><label className="field-label" htmlFor="new-user-role">Access role</label><select id="new-user-role" name="roleKey" className="field"><option value="department_head">Department Head</option><option value="department_admin">Department Administrator</option><option value="employee">Employee</option>{isPlatformAdmin && <><option value="management_reviewer">Management Reviewer</option><option value="director">Director · Super Admin access</option><option value="super_admin">Super Admin</option></>}</select></div>
          <div><label className="field-label" htmlFor="new-user-department">Department</label><select id="new-user-department" name="departmentCode" className="field" required>{departments.map((department) => <option key={department.code} value={department.code}>{department.name}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="field-label" htmlFor="new-user-password">Initial password</label><input id="new-user-password" name="password" className="field" type="password" minLength={12} autoComplete="new-password" required /></div>
          <p className="text-[10px] leading-4 text-slate-400 sm:col-span-2">Use a unique initial password and share it through an approved secure channel. Access changes are written to the audit trail.</p>
          <div className="sm:col-span-2"><button disabled={busy} className="btn-primary"><UserPlus size={14} />{busy ? "Creating…" : "Create account"}</button></div>
        </form>
      </section>

      <section className="surface overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center bg-slate-50 text-slate-600"><Users size={17} /></span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Current account access</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Assigned roles and {currentDepartmentCode} scope</p>
          </div>
          <ShieldCheck size={16} className="ml-auto text-emerald-600" />
        </div>
        <div className="max-h-[440px] divide-y divide-slate-100 overflow-y-auto">
          {users.map((user) => (
            <div key={`${user.id}-${user.role_key}-${user.department_code}`} className="flex flex-wrap items-center gap-3 px-5 py-3 transition hover:bg-slate-50/70">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[9px] font-semibold text-slate-600">
                {user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-slate-800">{user.name}</div>
                <div className="truncate text-[10px] text-slate-400">{user.email} · <span className={user.status === "active" ? "text-emerald-700" : "text-rose-700"}>{user.status}</span></div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-medium capitalize text-slate-700">{user.role_key.replaceAll("_", " ")}</div>
                <div className="text-[9px] text-slate-400">{user.department || "All departments"}</div>
              </div>
              {(isPlatformAdmin || canManageDepartmentUsers) && (
                <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto">
                  {user.id !== currentUserId && (
                    <>
                      <select aria-label={`Change ${user.name} role`} defaultValue={user.role_key} onChange={(event) => void changeRole(user, event.target.value)} className="h-7 max-w-44 border border-slate-200 bg-white px-2 text-[10px] text-slate-600">
                        {isPlatformAdmin && <option value="super_admin">Super Admin · all</option>}
                        {isPlatformAdmin && <option value="director">Director · all</option>}
                        <option value="department_head">Department Head</option>
                        <option value="department_admin">Department Admin</option>
                        {isPlatformAdmin && <option value="management_reviewer">Management Reviewer</option>}
                        <option value="employee">Employee</option>
                      </select>
                      {isPlatformAdmin && <button onClick={() => void resetAuthenticator(user)} className="border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50">Reset {currentDepartmentCode} OTP</button>}
                      <button onClick={() => void updateStatus(user)} className="border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50">{user.status === "active" ? "Disable" : "Enable"}</button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
          {!users.length && <p className="px-5 py-10 text-center text-xs text-slate-400">No user accounts available.</p>}
        </div>
      </section>

      {canManageExitAccess && (
        <section className="surface overflow-hidden xl:col-span-2">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center bg-rose-50 text-msi-red"><ShieldCheck size={17} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-slate-900">Exit Process access</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Grant or revoke HR Exit Process access for active users in this organization without changing their other department roles.</p>
            </div>
            <input aria-label="Search company users" className="field h-8 max-w-64 text-xs" placeholder="Search name or email" value={exitAccessSearch} onChange={(event) => setExitAccessSearch(event.target.value)} />
          </div>
          <div className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto">
            {visibleExitAccessUsers.map((user) => (
              <div key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-3 transition hover:bg-slate-50/70">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-800">{user.name}</div>
                  <div className="truncate text-[10px] text-slate-400">{user.email}</div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${user.has_exit_access ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                  {user.has_exit_access ? "Exit access enabled" : "No exit access"}
                </span>
                {user.id !== currentUserId && (
                  <button type="button" disabled={busy} onClick={() => void changeExitAccess(user)} className={user.has_exit_access ? "btn-secondary h-8 text-[11px]" : "btn-primary h-8 text-[11px]"}>
                    {user.has_exit_access ? "Revoke access" : "Grant access"}
                  </button>
                )}
              </div>
            ))}
            {!visibleExitAccessUsers.length && <p className="px-5 py-8 text-center text-xs text-slate-400">{exitAccessSearch ? "No matching active users." : "No active company users available."}</p>}
          </div>
          <p className="border-t border-slate-100 px-5 py-3 text-[10px] leading-4 text-slate-400">Delegated users receive only Exit Process read/update permissions. Changes are audit logged; users must switch to HRA or sign in again to refresh their access.</p>
        </section>
      )}
    </div>
  );
}
