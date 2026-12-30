import { redirect } from "next/navigation";
import { ExitProcessWorkspace } from "@/components/exit-process-workspace";
import { BrandLogo } from "@/components/common/brand-logo";
import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ExitProcessPage() {
  const session = await readSession();
  if (!session) redirect("/login");
  const departmentCode = session.departmentCode.toUpperCase();
  let granted = false;
  try {
    const { rows: [grant] } = await database().query(
      `select 1 from user_exit_process_access e join departments d on d.id=e.department_id
       where e.organization_id=$1 and e.user_id=$2 and d.code='HRA' limit 1`,
      [session.organizationId, session.userId],
    );
    granted = Boolean(grant);
  } catch { granted = false; }
  const canAccess = (session.permissions.includes("platform.manage") && !session.impersonatorId) || departmentCode === "HRA" || granted;
  if (!canAccess) {
    return <main className="msi-auth-bg grid min-h-screen place-items-center p-6"><section className="surface anim-modal-in w-full max-w-md overflow-hidden text-center shadow-xl"><div className="h-[2.5px] w-full bg-[#E21521]" /><div className="p-7"><BrandLogo variant="full" className="mx-auto mb-6 w-[240px]" /><h1 className="text-lg font-semibold text-slate-900">Exit Process access is restricted</h1><p className="mt-2 text-sm text-slate-500">Only HR and the DSA Super Admin can open Exit Process. Other departments do not see this module.</p><a className="btn-secondary mt-5" href="/">Return to DSA</a></div></section></main>;
  }
  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-6">
    <div className="mx-auto max-w-[1500px]">
      <a href="/" className="mb-4 inline-flex text-xs font-medium text-slate-500 hover:text-msi-red">← Back to DSA</a>
      <ExitProcessWorkspace />
    </div>
  </main>;
}
