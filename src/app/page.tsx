import { redirect } from "next/navigation";
import { DsaAdminPanel } from "@/components/dsa-admin-panel";
import { BrandLogo } from "@/components/common/brand-logo";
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
  if (!canUseAssigned || !session.departmentCode) return <main className="msi-auth-bg grid min-h-screen place-items-center p-6"><section className="surface anim-modal-in w-full max-w-md overflow-hidden text-center shadow-xl"><div className="h-[2.5px] w-full bg-[#E21521]" /><div className="p-7"><BrandLogo variant="full" className="mx-auto mb-6 w-[240px]" /><h1 className="text-lg font-semibold text-slate-900">No workspace is assigned</h1><p className="mt-2 text-sm text-slate-500">Ask the MSI platform administrator to assign your account to a department.</p><form action="/api/auth/logout" method="post"><button className="btn-secondary mt-5">Sign out</button></form></div></section></main>;
  const code = session.departmentCode.toUpperCase();
  let name = code;
  try {
    const { rows: [row] } = await database().query("select name from departments where organization_id=$1 and code=$2", [session.organizationId, code]);
    if (row?.name) name = String(row.name);
  } catch { /* Use the department code when the directory cannot be read. */ }
  const tabs = visibleWorkspaceTabs(await loadDepartmentNavigation(session.organizationId, code, name), session.roleKey, code, { isPlatformAdmin: false });
  redirect(firstWorkspacePath(code, tabs));
}
