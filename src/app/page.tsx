import { redirect } from "next/navigation";
import { DsaAdminPanel } from "@/components/dsa-admin-panel";
import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";
import { loadDepartmentNavigation } from "@/lib/workspace-navigation-server";
import { firstWorkspacePath, visibleWorkspaceTabs } from "@/lib/workspace-navigation";

export const dynamic = "force-dynamic";
export default async function HomePage() {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === "true") redirect("/login");
  const session = await readSession();
  if (!session) redirect("/login");
  const canUsePlatform = session.permissions.includes("platform.manage") && !session.impersonatorId;
  if (canUsePlatform) return <DsaAdminPanel user={{ id: session.userId, name: session.name, email: session.email, role: session.roleKey }} />;
  const canUseAssigned = session.permissions.includes("assigned.tasks.read") || session.permissions.includes("department.tasks.read") || session.permissions.includes("hr.tasks.read");
  if (!canUseAssigned || !session.departmentCode) return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="surface max-w-md p-7 text-center"><img src="/brand/variation-2a.png" alt="Mahavir Shree International" className="mx-auto mb-7 h-auto w-full max-w-[280px]"/><h1 className="text-lg font-semibold">No workspace is assigned</h1><p className="mt-2 text-sm text-slate-500">Ask the MSI platform administrator to assign your account to a department.</p><form action="/api/auth/logout" method="post"><button className="btn-secondary mt-5">Sign out</button></form></section></main>;
  const code = session.departmentCode.toUpperCase();
  let name = code;
  try {
    const { rows: [row] } = await database().query("select name from departments where organization_id=$1 and code=$2", [session.organizationId, code]);
    if (row?.name) name = String(row.name);
  } catch { /* Use the department code when the directory cannot be read. */ }
  const tabs = visibleWorkspaceTabs(await loadDepartmentNavigation(session.organizationId, code, name), session.roleKey, code, { isPlatformAdmin: false });
  redirect(firstWorkspacePath(code, tabs));
}
