import { Building2, Mail, ShieldCheck, UserRound } from "lucide-react";
import type { DepartmentModule } from "@/modules/departments/types";

type ProfileUser = { id: string; name: string; email: string; role: string; permissions: string[] };

export function ProfilePage({ user, department, isPlatformAdmin, onBack }: { user: ProfileUser; department: DepartmentModule; isPlatformAdmin: boolean; onBack: () => void }) {
  const roleLabel = user.role.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  const workspace = isPlatformAdmin ? "All departments" : `${department.name} (${department.code})`;
  return (
    <div className="anim-fade-up mx-auto max-w-4xl">
      <div className="mb-5">
        <button type="button" onClick={onBack} className="mb-3 text-xs font-medium text-slate-500 hover:text-msi-red">← Back to dashboard</button>
        <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-msi-red">Account</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">My profile</h1>
        <p className="mt-1 text-sm text-slate-500">Your MSI identity, role, and assigned workspace access.</p>
      </div>
      <section className="surface overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-slate-900 text-lg font-semibold text-white">
            {user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900">{user.name}</h2>
            <p className="mt-0.5 text-sm text-slate-500">{user.email}</p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
            <ShieldCheck size={14} />Active account
          </span>
        </div>
        <div className="grid gap-3 p-6 sm:grid-cols-2">
          <ProfileField icon={UserRound} label="Full name" value={user.name} />
          <ProfileField icon={Mail} label="Company email" value={user.email} />
          <ProfileField icon={ShieldCheck} label="Assigned role" value={roleLabel} />
          <ProfileField icon={Building2} label="Workspace access" value={workspace} />
        </div>
        <div className="border-t border-slate-100 p-6">
          <h3 className="text-sm font-semibold text-slate-900">Access permissions</h3>
          <p className="mt-1 text-xs text-slate-500">Permissions are assigned by your platform or department administrator.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {user.permissions.length ? (
              user.permissions.map((permission) => (
                <span key={permission} className="border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600">
                  {permission.replaceAll(".", " · ").replaceAll("_", " ")}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">No individual permissions listed.</span>
            )}
          </div>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-3.5 text-xs text-slate-500">
          Profile details are read-only. Contact your administrator to request a change.
        </div>
      </section>
    </div>
  );
}

function ProfileField({ icon: Icon, label, value }: { icon: typeof UserRound; label: string; value: string }) {
  return (
    <div className="flex min-w-0 gap-3 border border-slate-200 p-4 transition hover:border-slate-300">
      <span className="grid h-9 w-9 shrink-0 place-items-center bg-slate-100 text-slate-600"><Icon size={16} /></span>
      <div className="min-w-0">
        <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
        <div className="mt-1 break-words text-sm font-medium text-slate-800">{value}</div>
      </div>
    </div>
  );
}
